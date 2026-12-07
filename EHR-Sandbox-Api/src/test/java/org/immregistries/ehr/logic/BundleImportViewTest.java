package org.immregistries.ehr.logic;

import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.immregistries.ehr.api.entities.PatientExternalIdentifier;
import org.immregistries.ehr.api.repositories.PatientIdentifierRepository;
import org.immregistries.ehr.logic.mapping.forR4.PatientMapperR4;
import org.immregistries.ehr.logic.mapping.forR5.PatientMapperR5;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Viewing a bulk export's Patient file links each received patient to the
 * local one it matches. A patient the facility does not have yet has no
 * local id, and its link could not be saved (the key needs one): the whole
 * file failed with a 500, so the Compare and merge dialog could not show a
 * patient to import.
 */
class BundleImportViewTest {

    private static Facility facility() {
        Facility facility = new Facility();
        facility.setId(3);
        return facility;
    }

    private static ImmunizationRegistry registry() {
        ImmunizationRegistry registry = new ImmunizationRegistry();
        registry.setId(9);
        return registry;
    }

    @Nested
    @ExtendWith(MockitoExtension.class)
    class R5 {
        @Mock
        ResourceIdentificationService resourceIdentificationService;
        @Mock
        PatientIdentifierRepository patientIdentifierRepository;
        @Mock
        PatientMapperR5 patientMapper;
        @InjectMocks
        BundleImportServiceR5 service;

        private org.hl7.fhir.r5.model.Bundle bundle;

        @BeforeEach
        void bundle() {
            org.hl7.fhir.r5.model.Patient patient = new org.hl7.fhir.r5.model.Patient();
            patient.setId("Patient/remote-1");
            bundle = new org.hl7.fhir.r5.model.Bundle();
            bundle.addEntry().setResource(patient);
            when(patientMapper.toEhrPatient(any(org.hl7.fhir.r5.model.Patient.class))).thenReturn(new EhrPatient());
        }

        @Test
        void aPatientTheFacilityLacksIsSentWithoutALink() {
            when(resourceIdentificationService.getLocalPatientId(any(org.hl7.fhir.r5.model.Patient.class), any(), any())).thenReturn(null);

            assertThat(service.viewBundleAndMatchIdentifiers(registry(), facility(), bundle, false)).hasSize(1);
            verify(patientIdentifierRepository, never()).save(any());
        }

        @Test
        void aMatchedPatientIsLinkedToTheLocalOne() {
            when(resourceIdentificationService.getLocalPatientId(any(org.hl7.fhir.r5.model.Patient.class), any(), any())).thenReturn(5);

            assertThat(service.viewBundleAndMatchIdentifiers(registry(), facility(), bundle, false)).hasSize(1);
            ArgumentCaptor<PatientExternalIdentifier> link = ArgumentCaptor.forClass(PatientExternalIdentifier.class);
            verify(patientIdentifierRepository).save(link.capture());
            assertThat(link.getValue().getPatientId()).isEqualTo(5);
            assertThat(link.getValue().getImmunizationRegistryId()).isEqualTo(9);
            assertThat(link.getValue().getIdentifier()).isEqualTo("remote-1");
        }
    }

    @Nested
    @ExtendWith(MockitoExtension.class)
    class R4 {
        @Mock
        ResourceIdentificationService resourceIdentificationService;
        @Mock
        PatientIdentifierRepository patientIdentifierRepository;
        @Mock
        PatientMapperR4 patientMapper;
        @InjectMocks
        BundleImportServiceR4 service;

        private org.hl7.fhir.r4.model.Bundle bundle;

        @BeforeEach
        void bundle() {
            org.hl7.fhir.r4.model.Patient patient = new org.hl7.fhir.r4.model.Patient();
            patient.setId("Patient/remote-1");
            bundle = new org.hl7.fhir.r4.model.Bundle();
            bundle.addEntry().setResource(patient);
            when(patientMapper.toEhrPatient(any(org.hl7.fhir.r4.model.Patient.class))).thenReturn(new EhrPatient());
        }

        @Test
        void aPatientTheFacilityLacksIsSentWithoutALink() {
            when(resourceIdentificationService.getLocalPatientId(any(org.hl7.fhir.r4.model.Patient.class), any(), any())).thenReturn(null);

            assertThat(service.viewBundleAndMatchIdentifiers(registry(), facility(), bundle, false)).hasSize(1);
            verify(patientIdentifierRepository, never()).save(any());
        }

        @Test
        void aMatchedPatientIsLinkedToTheLocalOne() {
            when(resourceIdentificationService.getLocalPatientId(any(org.hl7.fhir.r4.model.Patient.class), any(), any())).thenReturn(5);

            assertThat(service.viewBundleAndMatchIdentifiers(registry(), facility(), bundle, false)).hasSize(1);
            ArgumentCaptor<PatientExternalIdentifier> link = ArgumentCaptor.forClass(PatientExternalIdentifier.class);
            verify(patientIdentifierRepository).save(link.capture());
            assertThat(link.getValue().getPatientId()).isEqualTo(5);
        }
    }
}
