package org.immregistries.ehr.logic;

import org.hl7.fhir.r5.model.IdType;
import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.immregistries.ehr.api.entities.PatientExternalIdentifier;
import org.immregistries.ehr.api.repositories.EhrPatientRepository;
import org.immregistries.ehr.api.repositories.PatientIdentifierRepository;
import org.immregistries.ehr.logic.mapping.interfaces.IPatientMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ResourceIdentificationServiceTest {

    private static final int FACILITY_ID = 3;

    @Mock
    private EhrPatientRepository ehrPatientRepository;
    @Mock
    private PatientIdentifierRepository patientIdentifierRepository;
    @InjectMocks
    private ResourceIdentificationService service;

    private Facility facility;
    private ImmunizationRegistry registry;

    @BeforeEach
    void entities() {
        facility = new Facility();
        facility.setId(FACILITY_ID);
        registry = new ImmunizationRegistry();
        registry.setId(9);
    }

    private static EhrPatient patient(int id) {
        EhrPatient patient = new EhrPatient();
        patient.setId(id);
        return patient;
    }

    private void facilityHas(int patientId) {
        when(ehrPatientRepository.findByFacilityIdAndId(FACILITY_ID, patientId)).thenReturn(Optional.of(patient(patientId)));
    }

    private void facilityLacks(int patientId) {
        when(ehrPatientRepository.findByFacilityIdAndId(FACILITY_ID, patientId)).thenReturn(Optional.empty());
    }

    // getOwnPatientId: the EHR's own id, only within the facility

    @Test
    void ownIdResolvesWhenThePatientIsInTheFacility() {
        facilityHas(5);

        assertThat(service.getOwnPatientId(new IdType("Patient/5"), facility)).isEqualTo(5);
    }

    @Test
    void ownIdOfAnotherFacilitysPatientDoesNotResolve() {
        facilityLacks(5);

        assertThat(service.getOwnPatientId(new IdType("Patient/5"), facility)).isNull();
    }

    @Test
    void anIdThatCannotBeLocalDoesNotResolveWithoutQuerying() {
        assertThat(service.getOwnPatientId(new IdType("Patient/abc"), facility)).isNull();
        assertThat(service.getOwnPatientId(new IdType("Patient/" + (Integer.MAX_VALUE + 1L)), facility)).isNull();
        verifyNoInteractions(ehrPatientRepository);
    }

    // getLocalPatientId(Reference, registry, facility), R5

    @Test
    void r5LocalReferenceWithoutRegistryIsTheEhrsOwnPatient() {
        facilityHas(5);

        assertThat(service.getLocalPatientId(new org.hl7.fhir.r5.model.Reference("Patient/5"), null, facility)).isEqualTo(5);
        verifyNoInteractions(patientIdentifierRepository);
    }

    @Test
    void r5UnknownLocalReferenceWithoutRegistryIsNull() {
        facilityLacks(987654);

        assertThat(service.getLocalPatientId(new org.hl7.fhir.r5.model.Reference("Patient/987654"), null, facility)).isNull();
    }

    @Test
    void r5ReferenceFromAnIisIsThatIissExternalId() {
        when(patientIdentifierRepository.findByIdentifierAndImmunizationRegistryId("5", 9))
                .thenReturn(Optional.of(new PatientExternalIdentifier(41, 9, "5")));

        assertThat(service.getLocalPatientId(new org.hl7.fhir.r5.model.Reference("Patient/5"), registry, facility)).isEqualTo(41);
        verifyNoInteractions(ehrPatientRepository);
    }

    @Test
    void r5UnknownExternalIdFromAnIisIsNull() {
        when(patientIdentifierRepository.findByIdentifierAndImmunizationRegistryId("5", 9)).thenReturn(Optional.empty());

        assertThat(service.getLocalPatientId(new org.hl7.fhir.r5.model.Reference("Patient/5"), registry, facility)).isNull();
    }

    @Test
    void r5IdentifierReferenceGoesByMrnWhateverTheCaller() {
        org.hl7.fhir.r5.model.Reference reference = new org.hl7.fhir.r5.model.Reference().setIdentifier(
                new org.hl7.fhir.r5.model.Identifier().setValue("MRN-1").setType(new org.hl7.fhir.r5.model.CodeableConcept(
                        new org.hl7.fhir.r5.model.Coding(IPatientMapper.IDENTIFIER_TYPE_SYSTEM, IPatientMapper.MRN_TYPE_VALUE, null))));
        when(ehrPatientRepository.findByFacilityIdAndMrn(FACILITY_ID, "MRN-1")).thenReturn(Optional.of(patient(8)));

        assertThat(service.getLocalPatientId(reference, null, facility)).isEqualTo(8);
        assertThat(service.getLocalPatientId(reference, registry, facility)).isEqualTo(8);
    }

    @Test
    void r5EmptyReferenceIsNull() {
        assertThat(service.getLocalPatientId(new org.hl7.fhir.r5.model.Reference(), null, facility)).isNull();
        verifyNoInteractions(ehrPatientRepository, patientIdentifierRepository);
    }

    // getLocalPatientId(Reference, registry, facility), R4

    @Test
    void r4LocalReferenceWithoutRegistryIsTheEhrsOwnPatient() {
        facilityHas(5);

        assertThat(service.getLocalPatientId(new org.hl7.fhir.r4.model.Reference("Patient/5"), null, facility)).isEqualTo(5);
        verifyNoInteractions(patientIdentifierRepository);
    }

    @Test
    void r4UnknownLocalReferenceWithoutRegistryIsNull() {
        facilityLacks(987654);

        assertThat(service.getLocalPatientId(new org.hl7.fhir.r4.model.Reference("Patient/987654"), null, facility)).isNull();
    }

    @Test
    void r4ReferenceFromAnIisIsThatIissExternalId() {
        when(patientIdentifierRepository.findByIdentifierAndImmunizationRegistryId("5", 9))
                .thenReturn(Optional.of(new PatientExternalIdentifier(41, 9, "5")));

        assertThat(service.getLocalPatientId(new org.hl7.fhir.r4.model.Reference("Patient/5"), registry, facility)).isEqualTo(41);
        verifyNoInteractions(ehrPatientRepository);
    }

    @Test
    void r4IdentifierReferenceFallsBackToSystemAndValue() {
        org.hl7.fhir.r4.model.Reference reference = new org.hl7.fhir.r4.model.Reference().setIdentifier(
                new org.hl7.fhir.r4.model.Identifier().setSystem("urn:sys").setValue("X-1"));
        when(ehrPatientRepository.findOneByFacilityIdAndIdentifier(FACILITY_ID, "urn:sys", "X-1")).thenReturn(Optional.of(patient(8)));

        assertThat(service.getLocalPatientId(reference, null, facility)).isEqualTo(8);
    }

    @Test
    void r4EmptyReferenceIsNull() {
        assertThat(service.getLocalPatientId(new org.hl7.fhir.r4.model.Reference(), null, facility)).isNull();
        verifyNoInteractions(ehrPatientRepository, patientIdentifierRepository);
    }
}
