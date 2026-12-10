package org.immregistries.ehr.api.controllers;

import org.immregistries.ehr.BulkImportController;
import org.immregistries.ehr.api.entities.BulkExchange;
import org.immregistries.ehr.api.entities.BulkImportStatus;
import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.immregistries.ehr.api.repositories.EhrGroupRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** A group's bulk import fails, with the reason, instead of being followed forever. */
@ExtendWith(MockitoExtension.class)
class BulkImportStatusEndpointTest {

    private static final String URL = "http://iis/status/1";

    @Mock
    BulkImportController bulkImportController;
    @Mock
    EhrGroupRepository ehrGroupRepository;
    @Spy
    Map<Integer, BulkImportStatus> resultCacheStore = new HashMap<>();
    @InjectMocks
    EhrGroupController controller;

    private final EhrGroup group = new EhrGroup();
    private final ImmunizationRegistry registry = new ImmunizationRegistry();
    private final List<Long> waits = new ArrayList<>();

    @BeforeEach
    void setUp() {
        group.setId(5);
        group.setImmunizationRegistry(registry);
        controller.sleeper = waits::add;
    }

    private static ResponseEntity<?> preparing(String retryAfter) {
        return ResponseEntity.accepted().body(Map.of("Retry-After", List.of(retryAfter)));
    }

    private static ResponseEntity<?> preparing(String retryAfter, String progress) {
        return ResponseEntity.accepted().body(Map.of("retry-after", List.of(retryAfter), "X-Progress", List.of(progress)));
    }

    /** Started, with the log a kickoff leaves (a stand-in entry). */
    private static BulkImportStatus started() {
        return BulkImportStatus.started(URL).withExchanges(List.of(BulkExchange.ehrNote("Export accepted")), null);
    }

    private static ResponseEntity<?> manifest() {
        return ResponseEntity.ok("{\"output\":[]}".getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void anErrorAnswerFailsTheImportWithTheIisCodeAndAnswer() {
        resultCacheStore.put(5, BulkImportStatus.started(URL));
        doReturn(ResponseEntity.status(404).body("{\"resourceType\":\"OperationOutcome\"}"))
                .when(bulkImportController).bulkCheckStatusHttpResponse(registry, URL);

        BulkImportStatus status = controller.remoteStatusRefresh(group, URL, 3, false);

        assertThat(status.getStatus()).isEqualTo(BulkImportStatus.FAILED);
        assertThat(status.getError()).isEqualTo("The IIS answered 404: {\"resourceType\":\"OperationOutcome\"}");
        assertThat(status.getLastAttemptCount()).isEqualTo(3);
        assertThat(status.getCheckUrl()).isEqualTo(URL);
        assertThat(resultCacheStore.get(5)).isSameAs(status);
        BulkExchange exchange = status.getExchanges().get(0);
        assertThat(exchange.getMethod()).isEqualTo("GET");
        assertThat(exchange.getUrl()).isEqualTo(URL);
        assertThat(exchange.getStatus()).isEqualTo(404);
        assertThat(exchange.getSummary()).isEqualTo("Error");
        assertThat(exchange.getBody()).isEqualTo("{\"resourceType\":\"OperationOutcome\"}");
        assertThat(exchange.isAsked()).isFalse();
    }

    @Test
    void anUnreachableIisFailsTheImport() {
        resultCacheStore.put(5, BulkImportStatus.started(URL));
        when(bulkImportController.bulkCheckStatusHttpResponse(registry, URL))
                .thenThrow(new RuntimeException(new IOException("Connection refused")));

        BulkImportStatus status = controller.remoteStatusRefresh(group, URL, 1, true);

        assertThat(status.getStatus()).isEqualTo(BulkImportStatus.FAILED);
        assertThat(status.getError()).isEqualTo("Could not reach the IIS: java.io.IOException: Connection refused");
        BulkExchange exchange = status.getExchanges().get(0);
        assertThat(exchange.getStatus()).isZero();
        assertThat(exchange.getSummary()).isEqualTo("No answer: java.io.IOException: Connection refused");
        assertThat(exchange.isAsked()).isTrue();
    }

    @Test
    void theThreadWaitsAsTheIisAsksThenRecordsTheManifest() {
        resultCacheStore.put(5, started());
        doReturn(preparing("2", "step 1"), preparing("x"), manifest())
                .when(bulkImportController).bulkCheckStatusHttpResponse(registry, URL);

        controller.pollImportStatus(group, URL, 1, EhrGroupController.FIRST_CHECK_DELAY);

        // The first wait, the IIS's Retry-After, then the default for a Retry-After that is not seconds.
        assertThat(waits).containsExactly(EhrGroupController.FIRST_CHECK_DELAY, 2L, EhrGroupController.DEFAULT_DELAY);
        BulkImportStatus done = resultCacheStore.get(5);
        assertThat(done.getStatus()).isEqualTo(BulkImportStatus.DONE);
        assertThat(done.getResult()).isEqualTo("{\"output\":[]}");
        assertThat(done.getLastAttemptCount()).isEqualTo(3);
        // The log runs on from the import's start, each check added.
        assertThat(done.getExchanges()).extracting(BulkExchange::getStatus, BulkExchange::getSummary).containsExactly(
                tuple(0, "Export accepted"),
                tuple(202, "Still preparing (step 1), retry after 2 s"),
                tuple(202, "Still preparing, retry after x"),
                tuple(200, "Files ready: the manifest (13 bytes)"));
    }

    @Test
    void theThreadStopsAtAnErrorAndRecordsIt() {
        resultCacheStore.put(5, BulkImportStatus.started(URL));
        doReturn(preparing("1"), ResponseEntity.status(500).body("Export crashed"))
                .when(bulkImportController).bulkCheckStatusHttpResponse(registry, URL);

        controller.pollImportStatus(group, URL, 1, 0);

        verify(bulkImportController, times(2)).bulkCheckStatusHttpResponse(registry, URL);
        assertThat(resultCacheStore.get(5).getError()).isEqualTo("The IIS answered 500: Export crashed");
    }

    @Test
    void theThreadGivesUpAfterItsLastCheck() {
        resultCacheStore.put(5, BulkImportStatus.started(URL));
        doReturn(preparing("1")).when(bulkImportController).bulkCheckStatusHttpResponse(registry, URL);

        controller.pollImportStatus(group, URL, 1, 0);

        verify(bulkImportController, times(EhrGroupController.MAX_STATUS_CHECKS)).bulkCheckStatusHttpResponse(registry, URL);
        BulkImportStatus failed = resultCacheStore.get(5);
        List<BulkExchange> log = failed.getExchanges();
        assertThat(log).hasSize(EhrGroupController.MAX_STATUS_CHECKS + 1);
        assertThat(log.get(log.size() - 1).getMethod()).isNull();
        assertThat(log.get(log.size() - 1).getSummary()).isEqualTo("Stopped asking after 30 checks");
        assertThat(failed.getStatus()).isEqualTo(BulkImportStatus.FAILED);
        assertThat(failed.getLastAttemptCount()).isEqualTo(EhrGroupController.MAX_STATUS_CHECKS);
        assertThat(failed.getError()).isEqualTo("The IIS had no files after 30 checks: the EHR stopped asking");
    }

    @Test
    void anInterruptedThreadStopsQuietly() {
        resultCacheStore.put(5, BulkImportStatus.started(URL));
        controller.sleeper = seconds -> {
            throw new InterruptedException();
        };

        controller.pollImportStatus(group, URL, 1, 5);

        verifyNoInteractions(bulkImportController);
        assertThat(resultCacheStore.get(5).getStatus()).isEqualTo(BulkImportStatus.STARTED);
        assertThat(Thread.interrupted()).isTrue();
    }

    @Test
    void aThreadOfAReplacedImportRecordsNothing() {
        BulkImportStatus newer = BulkImportStatus.started("http://iis/status/2");
        resultCacheStore.put(5, newer);
        doReturn(ResponseEntity.status(500).body("Export crashed"))
                .when(bulkImportController).bulkCheckStatusHttpResponse(registry, URL);

        controller.pollImportStatus(group, URL, 1, 0);

        assertThat(resultCacheStore.get(5)).isSameAs(newer);
    }

    @Test
    void askingAgainFollowsAFailedImportTheIisIsStillPreparing() throws InterruptedException {
        resultCacheStore.put(5, BulkImportStatus.failed(30, URL, "The IIS had no files after 30 checks"));
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(group));
        doReturn(preparing("4")).when(bulkImportController).bulkCheckStatusHttpResponse(registry, URL);
        // The restarted thread's first wait ends it, so the test sees what it was asked to wait.
        List<Long> threadWaits = Collections.synchronizedList(new ArrayList<>());
        controller.sleeper = seconds -> {
            threadWaits.add(seconds);
            throw new InterruptedException();
        };

        BulkImportStatus status = controller.getImportStatusWithForceRefresh(5).getBody();

        assertThat(status.getStatus()).isEqualTo(BulkImportStatus.IN_PROGRESS);
        assertThat(status.getLastAttemptCount()).isEqualTo(1);
        assertThat(status.getError()).isNull();
        // Asked from the importer: the failed import's log goes on.
        assertThat(status.getExchanges()).hasSize(1);
        assertThat(status.getExchanges().get(0).isAsked()).isTrue();
        for (int i = 0; i < 50 && threadWaits.isEmpty(); i++) {
            Thread.sleep(20);
        }
        assertThat(threadWaits).containsExactly(4L);
    }

    @Test
    void theLogKeepsTheLastHundredExchanges() {
        List<BulkExchange> many = new ArrayList<>();
        for (int i = 0; i < BulkImportStatus.EXCHANGE_LIMIT; i++) {
            many.add(BulkExchange.ehrNote("check " + i));
        }

        BulkImportStatus status = BulkImportStatus.inProgress(1, URL).withExchanges(many, BulkExchange.ehrNote("newest"));

        assertThat(status.getExchanges()).hasSize(BulkImportStatus.EXCHANGE_LIMIT);
        assertThat(status.getExchanges().get(0).getSummary()).isEqualTo("check 1");
        assertThat(status.getExchanges().get(BulkImportStatus.EXCHANGE_LIMIT - 1).getSummary()).isEqualTo("newest");
    }

    @Test
    void anErrorBodyIsCutAtTheLimit() {
        BulkExchange exchange = BulkExchange.request("GET", URL, 0, 500, "Error", "x".repeat(BulkExchange.BODY_LIMIT + 10), false);

        assertThat(exchange.getBody()).hasSize(BulkExchange.BODY_LIMIT + 1).endsWith("…");
    }

    @Test
    void askingAgainKeepsAnImportTheIisRefusedAtTheStart() {
        BulkImportStatus refused = BulkImportStatus.failed(0, null, "The IIS refused the export (403): Forbidden");
        resultCacheStore.put(5, refused);
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(group));

        assertThat(controller.getImportStatusWithForceRefresh(5).getBody()).isSameAs(refused);
        verify(bulkImportController, never()).bulkCheckStatusHttpResponse(any(), eq(URL));
    }

    @Test
    void cancellingSendsTheExportsDeleteAndStopsFollowingIt() {
        BulkImportStatus running = BulkImportStatus.inProgress(4, URL).withExchanges(List.of(BulkExchange.ehrNote("Export accepted")), null);
        resultCacheStore.put(5, running);
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(group));
        when(bulkImportController.bulkCancelHttpResponse(registry, URL)).thenReturn(ResponseEntity.accepted().body(""));

        BulkImportStatus status = controller.cancelImport(5).getBody();

        assertThat(status.getStatus()).isEqualTo(BulkImportStatus.CANCELLED);
        assertThat(status.getLastAttemptCount()).isEqualTo(4);
        assertThat(status.getExchanges()).extracting(BulkExchange::getMethod, BulkExchange::getStatus, BulkExchange::getSummary, BulkExchange::isAsked)
                .containsExactly(tuple(null, 0, "Export accepted", false), tuple("DELETE", 202, "Export cancelled", true));
        // A check answering after the cancel changes nothing.
        doReturn(manifest()).when(bulkImportController).bulkCheckStatusHttpResponse(registry, URL);
        assertThat(controller.remoteStatusRefresh(group, URL, 5, false)).isNull();
        assertThat(resultCacheStore.get(5)).isSameAs(status);
        // Nor does asking again.
        assertThat(controller.getImportStatusWithForceRefresh(5).getBody()).isSameAs(status);
        verify(bulkImportController, times(1)).bulkCheckStatusHttpResponse(registry, URL);
    }

    @Test
    void anExportTheIisNoLongerHasIsCancelledToo() {
        resultCacheStore.put(5, BulkImportStatus.inProgress(2, URL));
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(group));
        when(bulkImportController.bulkCancelHttpResponse(registry, URL)).thenReturn(ResponseEntity.status(404).body("{}"));

        BulkImportStatus status = controller.cancelImport(5).getBody();

        assertThat(status.getStatus()).isEqualTo(BulkImportStatus.CANCELLED);
        assertThat(status.getExchanges().get(0).getSummary()).isEqualTo("The IIS no longer had the export");
    }

    @Test
    void aRefusedCancelLeavesTheImportGoingWithTheRefusalLogged() {
        resultCacheStore.put(5, BulkImportStatus.started(URL));
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(group));
        when(bulkImportController.bulkCancelHttpResponse(registry, URL)).thenReturn(ResponseEntity.status(405).body("Not supported"));

        BulkImportStatus status = controller.cancelImport(5).getBody();

        assertThat(status.getStatus()).isEqualTo(BulkImportStatus.STARTED);
        BulkExchange refusal = status.getExchanges().get(0);
        assertThat(refusal.getStatus()).isEqualTo(405);
        assertThat(refusal.getSummary()).isEqualTo("Cancel refused");
        assertThat(refusal.getBody()).isEqualTo("Not supported");
    }

    @Test
    void anUnansweredCancelLeavesTheImportGoing() {
        resultCacheStore.put(5, BulkImportStatus.inProgress(1, URL));
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(group));
        when(bulkImportController.bulkCancelHttpResponse(registry, URL)).thenThrow(new RuntimeException(new IOException("Connection refused")));

        BulkImportStatus status = controller.cancelImport(5).getBody();

        assertThat(status.getStatus()).isEqualTo(BulkImportStatus.IN_PROGRESS);
        assertThat(status.getExchanges().get(0).getSummary()).isEqualTo("No answer: java.io.IOException: Connection refused");
    }

    @Test
    void onlyAnImportInProgressCanBeCancelled() {
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(group));
        assertThatThrownBy(() -> controller.cancelImport(5)).isInstanceOf(ResponseStatusException.class).hasMessageContaining("No import in progress");

        resultCacheStore.put(5, BulkImportStatus.success("{}", 3, URL));
        assertThatThrownBy(() -> controller.cancelImport(5)).isInstanceOf(ResponseStatusException.class);
        verifyNoInteractions(bulkImportController);
    }
}
