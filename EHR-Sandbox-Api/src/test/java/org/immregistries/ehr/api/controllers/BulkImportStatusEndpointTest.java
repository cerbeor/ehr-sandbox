package org.immregistries.ehr.api.controllers;

import org.immregistries.ehr.BulkImportController;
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

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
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

    private static ResponseEntity<?> manifest() {
        return ResponseEntity.ok("{\"output\":[]}".getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void anErrorAnswerFailsTheImportWithTheIisCodeAndAnswer() {
        resultCacheStore.put(5, BulkImportStatus.started(URL));
        doReturn(ResponseEntity.status(404).body("{\"resourceType\":\"OperationOutcome\"}"))
                .when(bulkImportController).bulkCheckStatusHttpResponse(registry, URL);

        BulkImportStatus status = controller.remoteStatusRefresh(group, URL, 3);

        assertThat(status.getStatus()).isEqualTo(BulkImportStatus.FAILED);
        assertThat(status.getError()).isEqualTo("The IIS answered 404: {\"resourceType\":\"OperationOutcome\"}");
        assertThat(status.getLastAttemptCount()).isEqualTo(3);
        assertThat(status.getCheckUrl()).isEqualTo(URL);
        assertThat(resultCacheStore.get(5)).isSameAs(status);
    }

    @Test
    void anUnreachableIisFailsTheImport() {
        resultCacheStore.put(5, BulkImportStatus.started(URL));
        when(bulkImportController.bulkCheckStatusHttpResponse(registry, URL))
                .thenThrow(new RuntimeException(new IOException("Connection refused")));

        BulkImportStatus status = controller.remoteStatusRefresh(group, URL, 1);

        assertThat(status.getStatus()).isEqualTo(BulkImportStatus.FAILED);
        assertThat(status.getError()).isEqualTo("Could not reach the IIS: java.io.IOException: Connection refused");
    }

    @Test
    void theThreadWaitsAsTheIisAsksThenRecordsTheManifest() {
        resultCacheStore.put(5, BulkImportStatus.started(URL));
        doReturn(preparing("2"), preparing("x"), manifest())
                .when(bulkImportController).bulkCheckStatusHttpResponse(registry, URL);

        controller.pollImportStatus(group, URL, 1, EhrGroupController.FIRST_CHECK_DELAY);

        // The first wait, the IIS's Retry-After, then the default for a Retry-After that is not seconds.
        assertThat(waits).containsExactly(EhrGroupController.FIRST_CHECK_DELAY, 2L, EhrGroupController.DEFAULT_DELAY);
        BulkImportStatus done = resultCacheStore.get(5);
        assertThat(done.getStatus()).isEqualTo(BulkImportStatus.DONE);
        assertThat(done.getResult()).isEqualTo("{\"output\":[]}");
        assertThat(done.getLastAttemptCount()).isEqualTo(3);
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
        for (int i = 0; i < 50 && threadWaits.isEmpty(); i++) {
            Thread.sleep(20);
        }
        assertThat(threadWaits).containsExactly(4L);
    }

    @Test
    void askingAgainKeepsAnImportTheIisRefusedAtTheStart() {
        BulkImportStatus refused = BulkImportStatus.failed(0, null, "The IIS refused the export (403): Forbidden");
        resultCacheStore.put(5, refused);
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(group));

        assertThat(controller.getImportStatusWithForceRefresh(5).getBody()).isSameAs(refused);
        verify(bulkImportController, never()).bulkCheckStatusHttpResponse(any(), eq(URL));
    }
}
