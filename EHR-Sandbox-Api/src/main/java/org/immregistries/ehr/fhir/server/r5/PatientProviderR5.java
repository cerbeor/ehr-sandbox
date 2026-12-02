package org.immregistries.ehr.fhir.server.r5;

import org.immregistries.ehr.fhir.server.FhirRequestSourceService;
import ca.uhn.fhir.rest.annotation.*;
import ca.uhn.fhir.rest.api.MethodOutcome;
import ca.uhn.fhir.rest.api.server.RequestDetails;
import ca.uhn.fhir.rest.param.StringParam;
import ca.uhn.fhir.rest.param.TokenAndListParam;
import ca.uhn.fhir.rest.server.IResourceProvider;
import ca.uhn.fhir.rest.server.exceptions.InvalidRequestException;
import ca.uhn.fhir.rest.server.exceptions.ResourceNotFoundException;
import ca.uhn.fhir.rest.server.servlet.ServletRequestDetails;
import jakarta.transaction.Transactional;
import org.hl7.fhir.r5.model.IdType;
import org.hl7.fhir.r5.model.Patient;
import org.hl7.fhir.r5.model.ResourceType;
import org.immregistries.ehr.api.entities.*;
import org.immregistries.ehr.api.repositories.EhrPatientRepository;
import org.immregistries.ehr.api.repositories.FacilityRepository;
import org.immregistries.ehr.fhir.server.IdentifierSearchUtil;
import org.immregistries.ehr.fhir.server.ServerHelper;
import org.immregistries.ehr.logic.ResourceIdentificationService;
import org.immregistries.ehr.logic.mapping.forR5.PatientMapperR5;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;

import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static org.immregistries.ehr.fhir.server.FhirAuthInterceptor.FACILITY;

@Controller
public class PatientProviderR5 implements IResourceProvider, EhrFhirProviderR5<Patient> {
    private static final Logger logger = LoggerFactory.getLogger(PatientProviderR5.class);

    @Autowired
    private FhirRequestSourceService requestSource;
    @Autowired
    private PatientMapperR5 patientMapper;
    @Autowired
    private FacilityRepository facilityRepository;
    @Autowired
    private EhrPatientRepository patientRepository;
    @Autowired
    private ResourceIdentificationService resourceIdentificationService;

    @Override
    public Class<Patient> getResourceType() {
        return Patient.class;
    }

    @Override
    public ResourceType getResourceName() {
        return ResourceType.Patient;
    }

    @Read
    @Transactional
    public Patient Read(@IdParam IdType theId, RequestDetails requestDetails) {
        User user = ServerHelper.currentUser();
        Facility facility = (Facility) requestDetails.getAttribute(FACILITY);
        return patientRepository.findByFacilityIdAndId(facility.getId(), Integer.valueOf(theId.getIdPart()))
                .map(this::toServed)
                .orElseThrow(() -> new InvalidRequestException("HAPI-1996: Resource " + theId + " is not known"));
    }

    @Search
    @Transactional
    public List<Patient> search(RequestDetails requestDetails, @OptionalParam(name = Patient.SP_FAMILY) StringParam theFamilyName,
                                @OptionalParam(name = Patient.SP_IDENTIFIER)
                                TokenAndListParam theIdentifier) {
        Stream<EhrPatient> ehrPatientStream = null;
        User user = ServerHelper.currentUser();
        Facility facility = (Facility) requestDetails.getAttribute(FACILITY);

        if (theIdentifier != null) {
            ehrPatientStream = IdentifierSearchUtil.getStream(theIdentifier, facility, patientRepository)
                    .map(entity -> (EhrPatient) entity);
        } else {
            ehrPatientStream = StreamSupport.stream(patientRepository.findByFacilityId(facility.getId()).spliterator(), false);
        }
        return ehrPatientStream
                .map(this::toServed).collect(Collectors.toList());
    }

    /**
     * The R5 mapper leaves the id out (unlike R4's); this server needs it so a
     * read can be sent back as an update.
     */
    private Patient toServed(EhrPatient ehrPatient) {
        Patient patient = patientMapper.toFhir(ehrPatient);
        patient.setId(new IdType("Patient", EhrUtils.convert(ehrPatient.getId())));
        return patient;
    }


    @Create
    public MethodOutcome create(@ResourceParam Patient fhirPatient, RequestDetails requestDetails) {
        return create(fhirPatient,
                requestSource.facility(requestDetails));
    }

    public MethodOutcome create(Patient patient, Facility facility) {
        EhrPatient ehrPatient = patientMapper.toEhrPatient(patient);
        ehrPatient.setFacility(facility);
        ehrPatient.setCreatedDate(new Date());
        ehrPatient.setUpdatedDate(new Date());
        ehrPatient = patientRepository.save(ehrPatient);
        return new MethodOutcome().setId(new IdType().setValue(EhrUtils.convert(ehrPatient.getId()))).setCreated(true);
    }

    /**
     * PUT [facility]/Patient/[id] (see {@link FhirRequestSourceService}): an IIS push
     * matches the patient by identifiers or external ids; a user's own call replaces
     * the facility's patient named by the URL id, or answers 404.
     */
    @Update
    @Transactional
    public MethodOutcome update(@IdParam IdType theId, @ResourceParam Patient patient, ServletRequestDetails requestDetails) {
        Optional<ImmunizationRegistry> registry = requestSource.pushingRegistry(requestDetails);
        if (registry.isPresent()) {
            return update(patient, requestDetails, registry.get());
        }
        Facility facility = requestSource.facility(requestDetails);
        EhrPatient oldPatient = patientRepository.findByFacilityIdAndId(facility.getId(), FhirRequestSourceService.localId(theId))
                .orElseThrow(() -> new ResourceNotFoundException(theId));
        return replace(oldPatient, patient, facility);
    }

    public MethodOutcome update(@ResourceParam Patient patient, ServletRequestDetails requestDetails, ImmunizationRegistry immunizationRegistry) {
        Facility facility = requestSource.facility(requestDetails);
        return update(patient, facility, immunizationRegistry);
    }

    public MethodOutcome update(@ResourceParam Patient patient, Facility facility, ImmunizationRegistry immunizationRegistry) {
        /**
         * Fixing references with ids and stored ids
         *
         * if not recognised store unmatched reference ?
         */
        Integer dbPatientId = resourceIdentificationService.getLocalPatientId(patient, immunizationRegistry, facility);
        EhrPatient oldPatient = patientRepository.findByFacilityIdAndId(facility.getId(), dbPatientId).orElse(null);

        if (oldPatient != null) {
            return replace(oldPatient, patient, facility);
        } else {
            return create(patient, facility);
        }
    }

    private MethodOutcome replace(EhrPatient oldPatient, Patient patient, Facility facility) {
        EhrPatient ehrPatient = patientMapper.toEhrPatient(patient);
        ehrPatient.setFacility(facility);
        ehrPatient.setUpdatedDate(new Date());
        // old patient is still stored in hibernate envers table
        ehrPatient.setId(oldPatient.getId());
        ehrPatient.setCreatedDate(oldPatient.getCreatedDate());

        ehrPatient = patientRepository.save(ehrPatient);
        Patient updated = patientMapper.toFhir(ehrPatient, facility);
        updated.setId(new IdType("Patient", EhrUtils.convert(ehrPatient.getId())));
        return new MethodOutcome()
                .setId(new IdType().setValue(EhrUtils.convert(ehrPatient.getId())))
                .setResource(updated);
    }

}
