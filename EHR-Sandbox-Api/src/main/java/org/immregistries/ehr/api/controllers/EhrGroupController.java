package org.immregistries.ehr.api.controllers;

import ca.uhn.fhir.rest.api.MethodOutcome;
import ca.uhn.fhir.rest.client.api.IGenericClient;
import ca.uhn.fhir.rest.client.api.IHttpResponse;
import ca.uhn.fhir.rest.client.interceptor.CapturingInterceptor;
import ca.uhn.fhir.rest.server.exceptions.BaseServerResponseException;
import com.github.javafaker.Faker;
import org.apache.commons.lang3.RandomStringUtils;
import org.apache.commons.lang3.StringUtils;
import org.hl7.fhir.instance.model.api.IBaseParameters;
import org.hl7.fhir.instance.model.api.IBaseResource;
import org.immregistries.ehr.BulkImportController;
import org.immregistries.ehr.api.ImmunizationRegistryService;
import org.immregistries.ehr.api.ProcessingFlavor;
import org.immregistries.ehr.api.entities.*;
import org.immregistries.ehr.api.entities.embedabbles.EhrGroupCharacteristic;
import org.immregistries.ehr.api.entities.embedabbles.EhrIdentifier;
import org.immregistries.ehr.api.repositories.EhrGroupRepository;
import org.immregistries.ehr.api.repositories.EhrPatientRepository;
import org.immregistries.ehr.api.repositories.FacilityRepository;
import org.immregistries.ehr.fhir.FhirComponentsDispatcher;
import org.immregistries.ehr.fhir.client.ResourceClient;
import org.immregistries.ehr.fhir.server.IGroupProvider;
import org.immregistries.ehr.logic.ResourceIdentificationService;
import org.immregistries.ehr.logic.mapping.interfaces.IGroupMapper;
import org.immregistries.ehr.logic.mapping.interfaces.IOrganizationMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.immregistries.ehr.logic.SchoolMessagePrinter;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static org.immregistries.ehr.api.controllers.ControllerHelper.*;


@RestController
@RequestMapping({GROUP_PATH})
public class EhrGroupController {
    @PersistenceContext
    private EntityManager entityManager;


    public static long DEFAULT_DELAY = 60;
    /** Seconds before the first status check, and how many checks before giving up. */
    static final long FIRST_CHECK_DELAY = 5;
    static final int MAX_STATUS_CHECKS = 30;
    @Autowired
    Map<Integer, BulkImportStatus> resultCacheStore;

    Logger logger = LoggerFactory.getLogger(EhrGroupController.class);

    @Autowired()
    private FhirComponentsDispatcher fhirComponentsDispatcher;
    @Autowired
    private ImmunizationRegistryService immunizationRegistryService;
    @Autowired
    private EhrGroupRepository ehrGroupRepository;
    @Autowired
    private EhrPatientRepository ehrPatientRepository;
    @Autowired
    private FacilityRepository facilityRepository;


    @Autowired
    private FhirClientController fhirClientController;
    @Autowired
    private FhirConversionController fhirConversionController;
    @Autowired
    private BulkImportController bulkImportController;
    @Autowired
    private ResourceIdentificationService resourceIdentificationService;

    @Autowired
    private ResourceClient resourceClient;

    @GetMapping(GROUP_ID_SUFFIX)
    public EhrGroup get(@PathVariable(GROUP_ID) Integer groupId) {
        return ehrGroupRepository.findById(groupId).get();
    }

    @PostMapping()
    @Transactional()
    public ResponseEntity<Integer> post(@PathVariable(FACILITY_ID) Integer facilityId,
                                        @RequestBody EhrGroup ehrGroup) {
        if (ehrGroupRepository.existsByFacilityIdAndName(facilityId, ehrGroup.getName())) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_ACCEPTABLE, "Name already used for this facility");
        } else {
            Facility facility = facilityRepository.findById(facilityId).get();
            ehrGroup.setFacility(facility);
            EhrGroup newEntity = ehrGroupRepository.save(ehrGroup);
            if (ehrGroup.getImmunizationRegistry() != null) {
                MethodOutcome methodOutcome = resourceClient.create(fhirComponentsDispatcher.groupMapper().toFhir(ehrGroup), ehrGroup.getImmunizationRegistry());
//                fhirClientController.postResource(ehrGroup.getImmunizationRegistry().getId(), "Group", fhirConversionController.groupResource(newEntity.getId()).getBody());
            }
            return new ResponseEntity<>(newEntity.getId(), HttpStatus.CREATED);
        }
    }


    @PutMapping({"", GROUP_ID_SUFFIX})
    @Transactional
    public ResponseEntity<EhrGroup> put(@PathVariable(FACILITY_ID) Integer facilityId, @RequestBody EhrGroup ehrGroup) {
        EhrGroup oldEntity = ehrGroupRepository.findByFacilityIdAndId(facilityId, ehrGroup.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "Invalid ids"));
        Optional<EhrGroup> groupUsingNewName = ehrGroupRepository.findByFacilityIdAndId(facilityId, ehrGroup.getId());
        if (groupUsingNewName.isPresent() && !groupUsingNewName.get().getId().equals(oldEntity.getId())) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_ACCEPTABLE, "Name already used by another group");
        } else {
            ehrGroup.setFacility(oldEntity.getFacility());
            ehrGroup.setId(oldEntity.getId());
            /**
             * Set read only Json fields
             */
            ehrGroup.setMembers(new LinkedHashSet<>(oldEntity.getMembers()));
            if (ehrGroup.getImmunizationRegistry() == null) {
                EhrGroup newEntity = ehrGroupRepository.save(ehrGroup);
                return new ResponseEntity<>(newEntity, HttpStatus.ACCEPTED);
            } else {
                IGroupMapper groupMapper = fhirComponentsDispatcher.groupMapper();
                IBaseResource group = groupMapper.toFhir(ehrGroup);
                MethodOutcome methodOutcome = resourceClient.updateOrCreate(group, "Group", groupMapper.extractGroupIdentifier(group), ehrGroup.getImmunizationRegistry());
                if (methodOutcome.getCreated() != null) {
                    return new ResponseEntity<>(refreshOne(oldEntity.getId()), HttpStatus.ACCEPTED);
                } else if (methodOutcome.getResource() != null) {
                    ((IGroupProvider) fhirComponentsDispatcher.provider("Group")).update(methodOutcome.getResource(), ehrGroup.getFacility(), ehrGroup.getImmunizationRegistry());
                    return new ResponseEntity<>(ehrGroupRepository.findByFacilityIdAndId(ehrGroup.getFacility().getId(), ehrGroup.getId()).get(), HttpStatus.ACCEPTED);
                } else {
                    throw new RuntimeException("Error parsing fhir Update result");
                }
            }
        }
    }

    @GetMapping("/$random")
    public EhrGroup random(@PathVariable(FACILITY_ID) Integer facilityId) {
        Faker faker = new Faker();
        EhrGroup ehrGroup = new EhrGroup();
        ehrGroup.setName(faker.educator().campus());
        ehrGroup.setDescription("Randomly generated group in EHR Sandbox including randomly selected patients in facility");
        ehrGroup.setType("Person");

        EhrGroupCharacteristic ehrGroupCharacteristic = new EhrGroupCharacteristic();
        ehrGroupCharacteristic.setCodeSystem("Some-State-Denomination-System/" + RandomStringUtils.random(3, false, true));
        ehrGroupCharacteristic.setCodeValue("Grade"); // Date, tranfered students, majors, special program
        ehrGroupCharacteristic.setValue(RandomStringUtils.random(1, false, true));
        ehrGroup.setEhrGroupCharacteristics(new HashSet<>(1));
        ehrGroup.getEhrGroupCharacteristics().add(ehrGroupCharacteristic);

        EhrIdentifier ehrIdentifier = new EhrIdentifier();
        ehrIdentifier.setValue(RandomStringUtils.random(15, true, true));
        ehrIdentifier.setSystem(resourceIdentificationService.getFacilityGroupIdentifierSystem(facilityRepository.findById(facilityId).orElseThrow()));
        ehrGroup.getIdentifiers().add(ehrIdentifier);

//        Iterator<EhrPatient> facilityPatients = ehrPatientRepository.findByFacilityId(facility.getId()).iterator();
//
//        ehrGroup.setPatientList(new HashSet<>(4));
//        Random random = new Random();
//        EhrPatient patient = null;
//        while (facilityPatients.hasNext()) {
//            patient = facilityPatients.next();
//            if (random.nextFloat() > 0.7) {
//                ehrGroup.getPatientList().add(patient);
//            }
//        }
//        if (ehrGroup.getPatientList().isEmpty() && patient != null) {
//            ehrGroup.getPatientList().add(patient);
//        }
        return ehrGroup;
    }


    @GetMapping()
    public ResponseEntity<?> getAll(@PathVariable(FACILITY_ID) Integer facilityId, @RequestParam("name") Optional<String> name) {
        if (name.isPresent()) {
            return ResponseEntity.ok(ehrGroupRepository.findByFacilityIdAndName(facilityId, name.get())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Not Found")));
        } else {
            Iterable<EhrGroup> ehrGroups = ehrGroupRepository.findByFacilityId(facilityId);
            Stream<EhrGroup> stream = StreamSupport.stream(ehrGroups.spliterator(), false);
            for (Facility childFacility : facilityRepository.findByParentFacilityId(facilityId)) {
                Iterable<EhrGroup> childEhrGroups = ehrGroupRepository.findByFacilityId(childFacility.getId());
                stream = Stream.concat(stream, StreamSupport.stream(childEhrGroups.spliterator(), false));
            }
            return ResponseEntity.ok().body(stream.collect(Collectors.toList()));
        }
    }

    @GetMapping(GROUP_ID_SUFFIX + "/$import-status")
    public ResponseEntity<BulkImportStatus> getImportStatus(@PathVariable(GROUP_ID) Integer groupId) {
        return ResponseEntity.ok(resultCacheStore.get(groupId));
    }

    /** Asks the IIS now. A failed import that the IIS is still preparing is followed again. */
    @GetMapping(GROUP_ID_SUFFIX + "/$import-status-refresh")
    public ResponseEntity<BulkImportStatus> getImportStatusWithForceRefresh(@PathVariable(GROUP_ID) Integer groupId) {
        EhrGroup ehrGroup = ehrGroupRepository.findById(groupId).orElseThrow();
        BulkImportStatus bulkImportStatus = resultCacheStore.get(groupId);
        if (bulkImportStatus == null || ehrGroup.getImmunizationRegistry() == null) {
            throw new RuntimeException("No import found");
        }
        if (BulkImportStatus.DONE.equals(bulkImportStatus.getStatus())
                || BulkImportStatus.CANCELLED.equals(bulkImportStatus.getStatus())
                || bulkImportStatus.getCheckUrl() == null) {
            return ResponseEntity.ok(bulkImportStatus);
        }
        if (BulkImportStatus.FAILED.equals(bulkImportStatus.getStatus())) {
            // Followed again from the start: this is its first check.
            BulkImportStatus refreshed = remoteStatusRefresh(ehrGroup, bulkImportStatus.getCheckUrl(), 1, true);
            if (refreshed != null && refreshed.isInProgress()) {
                startStatusPoller(ehrGroup, bulkImportStatus.getCheckUrl(), 2, waitOf(refreshed));
            }
        } else {
            remoteStatusRefresh(ehrGroup, bulkImportStatus.getCheckUrl(), bulkImportStatus.getLastAttemptCount(), true);
        }
        return ResponseEntity.ok(resultCacheStore.get(groupId));
    }

    /**
     * Cancels the group's import while the IIS prepares the files: DELETE on
     * its status url. Accepted (or unknown to the IIS: 404), the import is
     * cancelled and the EHR stops asking; refused, it goes on, the refusal in
     * its log. A POST, not a DELETE: the CORS mapping (EhrApiApplication)
     * allows no DELETE, which a proxied dev UI needs.
     */
    @PostMapping(GROUP_ID_SUFFIX + "/$import-cancel")
    public ResponseEntity<BulkImportStatus> cancelImport(@PathVariable(GROUP_ID) Integer groupId) {
        EhrGroup ehrGroup = ehrGroupRepository.findById(groupId).orElseThrow();
        BulkImportStatus current = resultCacheStore.get(groupId);
        if (current == null || !current.isInProgress() || current.getCheckUrl() == null || ehrGroup.getImmunizationRegistry() == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "No import in progress to cancel");
        }
        String url = current.getCheckUrl();
        long startedAt = new Date().getTime();
        BulkExchange exchange;
        boolean cancelled;
        try {
            ResponseEntity<String> answer = bulkImportController.bulkCancelHttpResponse(ehrGroup.getImmunizationRegistry(), url);
            int code = answer.getStatusCode().value();
            cancelled = answer.getStatusCode().is2xxSuccessful() || code == 404;
            String summary = answer.getStatusCode().is2xxSuccessful() ? "Export cancelled"
                    : code == 404 ? "The IIS no longer had the export" : "Cancel refused";
            exchange = BulkExchange.request("DELETE", url, startedAt, code, summary, answer.getStatusCode().is2xxSuccessful() ? null : answer.getBody(), true);
        } catch (RuntimeException e) {
            cancelled = false;
            exchange = BulkExchange.request("DELETE", url, startedAt, 0, "No answer: " + rootCause(e), null, true);
        }
        synchronized (this) {
            BulkImportStatus now = resultCacheStore.get(groupId);
            if (now == null || !Objects.equals(now.getCheckUrl(), url)) {
                // Another import started meanwhile: nothing to record here.
                return ResponseEntity.ok(now);
            }
            if (cancelled) {
                stopStatusPoller(groupId);
                resultCacheStore.put(groupId, BulkImportStatus.cancelled(now.getLastAttemptCount(), url).withExchanges(now.getExchanges(), exchange));
            } else {
                now.withExchanges(now.getExchanges(), exchange);
            }
            return ResponseEntity.ok(resultCacheStore.get(groupId));
        }
    }

    @PostMapping(GROUP_ID_SUFFIX + "/$import-view-result")
    public ResponseEntity<Set<EhrEntity>> getImportStatusResult(@PathVariable(GROUP_ID) Integer groupId, @RequestBody String url) {
//        BulkImportStatus bulkImportStatus = resultCacheStore.get(groupId);
        EhrGroup group = ehrGroupRepository.findById(groupId).get();
        return bulkImportController.viewBulkResult(group.getImmunizationRegistry().getId(), group.getFacility().getId(), url);
    }

    @GetMapping(GROUP_ID_SUFFIX + "/$import")
    @PostMapping(GROUP_ID_SUFFIX + "/$import")
    public ResponseEntity<?> bulkImport(@PathVariable(GROUP_ID) Integer groupId) throws IOException {
        EhrGroup ehrGroup = ehrGroupRepository.findById(groupId).get();
        ImmunizationRegistry immunizationRegistry = ehrGroup.getImmunizationRegistry();
        if (immunizationRegistry == null) {
            throw new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "Not remotely recorded");
        }
        IGenericClient client = fhirComponentsDispatcher.clientFactory().newGenericClient(immunizationRegistry);
        String id = getRemoteGroup(client, ehrGroup).getIdElement().getIdPart();
        stopStatusPoller(ehrGroup.getId());
        // A new import, a new log: the group found, then the export request (asked from the importer).
        List<BulkExchange> log = new ArrayList<>(List.of(BulkExchange.ehrNote("Found the group on the IIS as Group/" + id)));
        CapturingInterceptor sent = new CapturingInterceptor();
        long startedAt = new Date().getTime();
        IHttpResponse kickoff;
        try {
            kickoff = bulkImportController.bulkKickOffHttpResponse(immunizationRegistry.getId(),
                    id,
                    Optional.empty(),
                    Optional.of("Patient,Immunization"),
                    Optional.empty(),
                    Optional.empty(),
                    Optional.empty(),
                    sent);
        } catch (BaseServerResponseException e) {
            String exportUrl = sentUrl(sent, client, id);
            // HAPI throws on the IIS's error codes: the import failed at the start.
            BulkExchange refused = BulkExchange.request("GET", exportUrl, startedAt, e.getStatusCode(), "Export refused", e.getResponseBody(), true);
            resultCacheStore.put(ehrGroup.getId(), BulkImportStatus.failed(0, null,
                    "The IIS refused the export (" + e.getStatusCode() + "): " + e.getMessage()).withExchanges(log, refused));
            return ResponseEntity.ok(e.getStatusCode());
        } catch (RuntimeException e) {
            String exportUrl = sentUrl(sent, client, id);
            BulkExchange unanswered = BulkExchange.request("GET", exportUrl, startedAt, 0, "No answer: " + rootCause(e), null, true);
            resultCacheStore.put(ehrGroup.getId(), BulkImportStatus.failed(0, null,
                    "Could not ask the IIS for the export: " + e.getMessage()).withExchanges(log, unanswered));
            return ResponseEntity.ok(0);
        }
        logger.info("Kickoff status {}", kickoff.getStatus());
        String exportUrl = sentUrl(sent, client, id);
        List<String> contentLocation = kickoff.getHeaders("Content-Location");
        boolean accepted = kickoff.getStatus() == 200 || kickoff.getStatus() == 202;
        if (accepted && contentLocation != null && !contentLocation.isEmpty()) {
            String contentLocationUrl = contentLocation.get(0);
            log.add(BulkExchange.request("GET", exportUrl, startedAt, kickoff.getStatus(), "Export accepted, its status at " + contentLocationUrl, null, true));
            resultCacheStore.put(ehrGroup.getId(), BulkImportStatus.started(contentLocationUrl).withExchanges(log, null));
            startStatusPoller(ehrGroup, contentLocationUrl, 1, FIRST_CHECK_DELAY);
        } else if (accepted) {
            BulkExchange noLocation = BulkExchange.request("GET", exportUrl, startedAt, kickoff.getStatus(), "Export accepted, with no Content-Location", null, true);
            resultCacheStore.put(ehrGroup.getId(), BulkImportStatus.failed(0, null,
                    "The IIS accepted the export (" + kickoff.getStatus() + ") but gave no Content-Location to follow it").withExchanges(log, noLocation));
        } else {
            BulkExchange refused = BulkExchange.request("GET", exportUrl, startedAt, kickoff.getStatus(), "Export refused", String.valueOf(kickoff.getStatusInfo()), true);
            resultCacheStore.put(ehrGroup.getId(), BulkImportStatus.failed(0, null,
                    "The IIS refused the export (" + kickoff.getStatus() + "): " + kickoff.getStatusInfo()).withExchanges(log, refused));
        }
        return ResponseEntity.ok(kickoff.getStatus());
    }

    /** The export request's url as sent (the client's interceptors add the IIS facility to it), else as asked. */
    private static String sentUrl(CapturingInterceptor sent, IGenericClient client, String groupId) {
        if (sent.getLastRequest() != null && sent.getLastRequest().getUri() != null) {
            return sent.getLastRequest().getUri();
        }
        return client.getServerBase() + "/Group/" + groupId + "/$export?_type=Patient,Immunization";
    }

    /** How the status threads wait, in seconds: replaced by the tests. */
    @FunctionalInterface
    interface Sleeper {
        void sleep(long seconds) throws InterruptedException;
    }

    Sleeper sleeper = seconds -> Thread.sleep(seconds * 1000);
    /** One thread per group following its import; a new import stops the previous one's. */
    private final Map<Integer, Thread> statusPollers = new java.util.concurrent.ConcurrentHashMap<>();

    private void startStatusPoller(EhrGroup ehrGroup, String contentLocationUrl, int fromCheck, long firstWait) {
        stopStatusPoller(ehrGroup.getId());
        Thread thread = new Thread(null, () -> {
            try {
                pollImportStatus(ehrGroup, contentLocationUrl, fromCheck, firstWait);
            } finally {
                statusPollers.remove(ehrGroup.getId(), Thread.currentThread());
            }
        }, "bulk-import-group-" + ehrGroup.getId());
        statusPollers.put(ehrGroup.getId(), thread);
        thread.start();
    }

    private void stopStatusPoller(Integer groupId) {
        Thread previous = statusPollers.remove(groupId);
        if (previous != null) {
            previous.interrupt();
        }
    }

    /**
     * Waits, then asks the IIS (checks fromCheck to MAX_STATUS_CHECKS) until its
     * files are ready or it fails; still preparing after the last check is a
     * failure too. Stops quietly when interrupted or when another import of
     * the group replaced this one.
     */
    void pollImportStatus(EhrGroup ehrGroup, String contentLocationUrl, int fromCheck, long firstWait) {
        logger.info("Thread started");
        try {
            sleeper.sleep(firstWait);
            for (int count = fromCheck; count <= MAX_STATUS_CHECKS; count++) {
                BulkImportStatus status = remoteStatusRefresh(ehrGroup, contentLocationUrl, count, false);
                if (status == null || !status.isInProgress()) {
                    return;
                }
                if (count < MAX_STATUS_CHECKS) {
                    sleeper.sleep(waitOf(status));
                }
            }
            putIfCurrent(ehrGroup.getId(), contentLocationUrl, BulkImportStatus.failed(MAX_STATUS_CHECKS, contentLocationUrl,
                    "The IIS had no files after " + MAX_STATUS_CHECKS + " checks: the EHR stopped asking"),
                    BulkExchange.ehrNote("Stopped asking after " + MAX_STATUS_CHECKS + " checks"));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            logger.info("Thread Stopped");
        }
    }

    /**
     * Asks the IIS once and records its answer, and the exchange: done with
     * the manifest, in progress with the wait it asks for, or failed with its
     * error. Returns null when another import of the group replaced this one
     * (nothing recorded). Asked: from the importer, not the EHR's thread.
     */
    BulkImportStatus remoteStatusRefresh(EhrGroup ehrGroup, String contentLocationUrl, Integer count, boolean asked) {
        logger.info("Checking bulk status for the {} time", count);
        BulkImportStatus status;
        BulkExchange exchange;
        long startedAt = new Date().getTime();
        try {
            ResponseEntity<?> responseEntity = bulkImportController.bulkCheckStatusHttpResponse(ehrGroup.getImmunizationRegistry(), contentLocationUrl);
            int code = responseEntity.getStatusCode().value();
            if (responseEntity.getStatusCode().equals(HttpStatus.OK)) {
                byte[] manifest = (byte[]) Objects.requireNonNull(responseEntity.getBody());
                status = BulkImportStatus.success(new String(manifest, StandardCharsets.UTF_8), count, contentLocationUrl);
                exchange = BulkExchange.request("GET", contentLocationUrl, startedAt, code, "Files ready: the manifest (" + manifest.length + " bytes)", null, asked);
            } else if (responseEntity.getStatusCode().equals(HttpStatus.ACCEPTED)) {
                status = BulkImportStatus.inProgress(count, contentLocationUrl);
                status.setDelay(retryAfter(responseEntity.getBody()));
                String progress = header(responseEntity.getBody(), "X-Progress");
                String retry = header(responseEntity.getBody(), "Retry-After");
                exchange = BulkExchange.request("GET", contentLocationUrl, startedAt, code, "Still preparing"
                        + (progress == null ? "" : " (" + progress + ")")
                        + (retry == null ? "" : ", retry after " + retry + (status.getDelay() > 0 ? " s" : "")), null, asked);
            } else {
                status = BulkImportStatus.failed(count, contentLocationUrl,
                        "The IIS answered " + code + ": " + responseEntity.getBody());
                exchange = BulkExchange.request("GET", contentLocationUrl, startedAt, code, "Error", String.valueOf(responseEntity.getBody()), asked);
            }
        } catch (RuntimeException e) {
            status = BulkImportStatus.failed(count, contentLocationUrl, "Could not reach the IIS: " + rootCause(e));
            exchange = BulkExchange.request("GET", contentLocationUrl, startedAt, 0, "No answer: " + rootCause(e), null, asked);
        }
        return putIfCurrent(ehrGroup.getId(), contentLocationUrl, status, exchange) ? status : null;
    }

    private static Throwable rootCause(RuntimeException e) {
        return e.getCause() != null ? e.getCause() : e;
    }

    private static long waitOf(BulkImportStatus status) {
        return status.getDelay() > 0 ? status.getDelay() : DEFAULT_DELAY;
    }

    /**
     * Records a status, the import's exchanges carried over with this one added,
     * unless the group's import is now another one (another check url).
     */
    private synchronized boolean putIfCurrent(Integer groupId, String contentLocationUrl, BulkImportStatus status, BulkExchange exchange) {
        BulkImportStatus current = resultCacheStore.get(groupId);
        if (current != null && !Objects.equals(current.getCheckUrl(), contentLocationUrl)) {
            return false;
        }
        if (current != null && BulkImportStatus.CANCELLED.equals(current.getStatus())) {
            // A check answered after the cancel: the import stays cancelled.
            return false;
        }
        resultCacheStore.put(groupId, status.withExchanges(current == null ? null : current.getExchanges(), exchange));
        return true;
    }

    /** The Retry-After seconds of a 202's headers, 0 when absent or not a number of seconds. */
    private static long retryAfter(Object headers) {
        String value = header(headers, "Retry-After");
        try {
            return value == null ? 0 : Long.parseLong(value.trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /** A header of a 202's headers (any case), null when absent. */
    @SuppressWarnings("unchecked")
    private static String header(Object headers, String name) {
        if (!(headers instanceof Map)) {
            return null;
        }
        for (Map.Entry<String, List<String>> entry : ((Map<String, List<String>>) headers).entrySet()) {
            if (name.equalsIgnoreCase(entry.getKey()) && entry.getValue() != null && !entry.getValue().isEmpty()) {
                return entry.getValue().get(0);
            }
        }
        return null;
    }

    @PostMapping(GROUP_ID_SUFFIX + "/$add")
    @Transactional()
    public EhrGroup add(@PathVariable(GROUP_ID) Integer groupId, @RequestParam("patientId") Integer patientId) {
        EhrGroup ehrGroup = ehrGroupRepository.findById(groupId).get();
        EhrPatient ehrPatient = ehrPatientRepository.findByFacilityIdAndId(ehrGroup.getFacility().getId(), patientId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "Patient Not found"));
        ImmunizationRegistry immunizationRegistry = ehrGroup.getImmunizationRegistry();
        if (immunizationRegistry == null) {
            if (ehrGroup.member(ehrPatient.getId()).isEmpty()) {
                GroupMember member = ehrGroup.addMember(ehrGroup.newMember(ehrPatient));
                // A student is enrolled for the class's school year, until edited.
                if (member instanceof SchoolEnrollment) {
                    SchoolMessagePrinter.schoolYear(ehrGroup).ifPresent(year -> {
                        member.setPeriodStart(year.getPeriodStart());
                        member.setPeriodEnd(year.getPeriodEnd());
                    });
                }
            }
            EhrGroup newEntity = ehrGroupRepository.save(ehrGroup);
            return newEntity;
        } else {
            /**
             * First do match to get destination reference or identifier
             */
            IGenericClient client = fhirComponentsDispatcher.clientFactory().newGenericClient(immunizationRegistry);
            IBaseResource remoteGroup = getRemoteGroup(client, ehrGroup);
            EhrIdentifier ehrIdentifier = ehrPatient.getMrnEhrIdentifier();
            if (ehrIdentifier == null) {
                throw new RuntimeException("MRN required to add patient");
            }
            IBaseParameters in;
            if (ProcessingFlavor.R4.isActive()) {
                in = new org.hl7.fhir.r4.model.Parameters()
                        .addParameter("memberId", ehrIdentifier.toR4())
                        .addParameter("providerNpi", IOrganizationMapper.facilityIdToEhrIdentifier(ehrGroup.getFacility()).toR4());
            } else {
                in = new org.hl7.fhir.r5.model.Parameters()
                        .addParameter("memberId", ehrIdentifier.toR5())
                        .addParameter("providerNpi", IOrganizationMapper.facilityIdToEhrIdentifier(ehrGroup.getFacility()).toR5());
            }
            IBaseParameters out = client.operation().onInstance(remoteGroup.getIdElement()).named("$member-add").withParameters(in).execute();
            /**
             * update after result
             */
            return refreshOne(ehrGroup);
        }
    }

    /**
     * Sets a member's membership fields from the body: its period and
     * inactive, and for a school class's student their enrollment's (grade
     * period, own school year, exit reason; an exit reason makes it
     * inactive). A plain membership of a school class, from before
     * enrollments or before the group became a class, becomes an enrollment.
     */
    @PutMapping(GROUP_ID_SUFFIX + "/$enrollment")
    @Transactional
    public EhrGroup enrollment(@PathVariable(FACILITY_ID) Integer facilityId,
                               @PathVariable(GROUP_ID) Integer groupId,
                               @RequestParam("patientId") Integer patientId,
                               @RequestBody SchoolEnrollment fields) {
        EhrGroup ehrGroup = ehrGroupRepository.findByFacilityIdAndId(facilityId, groupId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "No group found"));
        GroupMember member = ehrGroup.member(patientId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "Not a member of the group"));
        if (ehrGroup.isSchoolClass() && !(member instanceof SchoolEnrollment)) {
            // Joined inheritance: the membership becomes an enrollment by gaining its school_enrollment row.
            entityManager.createNativeQuery("insert into school_enrollment (group_id, patient_id) values (?1, ?2)")
                    .setParameter(1, groupId)
                    .setParameter(2, patientId)
                    .executeUpdate();
            entityManager.clear(); // forgets the plain member, so the group is read again with the enrollment
            ehrGroup = ehrGroupRepository.findByFacilityIdAndId(facilityId, groupId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "No group found"));
            member = ehrGroup.member(patientId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "Not a member of the group"));
        }
        member.copyMembershipFrom(fields);
        if (member instanceof SchoolEnrollment enrollment && StringUtils.isNotBlank(enrollment.getExitReason())) {
            enrollment.setInactive(true);
        }
        return ehrGroupRepository.save(ehrGroup);
    }

    @PostMapping(GROUP_ID_SUFFIX + "/$remove")
    public EhrGroup remove_member(@PathVariable(GROUP_ID) Integer groupId, @RequestParam("patientId") Integer patientId) {
        EhrGroup ehrGroup = ehrGroupRepository.findById(groupId).get();
        EhrPatient ehrPatient = ehrPatientRepository.findByFacilityIdAndId(ehrGroup.getFacility().getId(), patientId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "Patient Not found"));
        ImmunizationRegistry immunizationRegistry = ehrGroup.getImmunizationRegistry();
        if (immunizationRegistry == null) {
            ehrGroup.getMembers().removeIf(member -> ehrPatient.getId().equals(member.getPatientId()));
            ehrGroupRepository.save(ehrGroup);
            return ehrGroup;
        } else {
            EhrIdentifier ehrIdentifier = ehrPatient.getMrnEhrIdentifier();
            IBaseParameters in;
            if (ProcessingFlavor.R4.isActive()) {
                in = new org.hl7.fhir.r4.model.Parameters()
                        .addParameter("memberId", ehrIdentifier.toR4())
                        .addParameter("providerNpi", IOrganizationMapper.facilityIdToEhrIdentifier(ehrGroup.getFacility()).toR4());
            } else {
                in = new org.hl7.fhir.r5.model.Parameters()
                        .addParameter("memberId", ehrIdentifier.toR5())
                        .addParameter("providerNpi", IOrganizationMapper.facilityIdToEhrIdentifier(ehrGroup.getFacility()).toR5());
            }
            /**
             * First do match to get destination reference or identifier
             */
            IBaseResource remoteGroup = getRemoteGroup(ehrGroup);
            IGenericClient client = fhirComponentsDispatcher.clientFactory().newGenericClient(immunizationRegistry);
            IBaseParameters out = client.operation().onInstance(remoteGroup.getIdElement()).named("$member-remove").withParameters(in).execute();
            return refreshOne(ehrGroup);
        }
    }

    @GetMapping(GROUP_ID_SUFFIX + "/$refresh")
    public EhrGroup refreshOne(@PathVariable(GROUP_ID) Integer groupId) {
        EhrGroup ehrGroup = ehrGroupRepository.findById(groupId).orElseThrow(() -> new RuntimeException("group not found"));
        return refreshOne(ehrGroup);
    }

    public EhrGroup refreshOne(EhrGroup ehrGroup) {
        ImmunizationRegistry immunizationRegistry = ehrGroup.getImmunizationRegistry();
        if (immunizationRegistry == null) {
            ehrGroup.setFacility(null);
            return ehrGroup;
        } else {
            IBaseResource remoteGroup = getRemoteGroup(ehrGroup);
            if (remoteGroup != null) {
                ((IGroupProvider) fhirComponentsDispatcher.provider("Group")).update(remoteGroup, ehrGroup.getFacility(), immunizationRegistry);
            }
            return ehrGroupRepository.findByFacilityIdAndId(ehrGroup.getFacility().getId(), ehrGroup.getId()).get();
        }
    }

    private IBaseResource getRemoteGroup(EhrGroup ehrGroup) {
        ImmunizationRegistry immunizationRegistry = ehrGroup.getImmunizationRegistry();
        if (immunizationRegistry == null) {
            throw new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "Not remotely recorded");
        }
        IGenericClient client = fhirComponentsDispatcher.clientFactory().newGenericClient(immunizationRegistry);
        return getRemoteGroup(client, ehrGroup);
    }

    private IBaseResource getRemoteGroup(IGenericClient client, EhrGroup ehrGroup) {
        return ((IGroupProvider) fhirComponentsDispatcher.provider("Group")).getRemoteGroup(client, ehrGroup);
    }


}
