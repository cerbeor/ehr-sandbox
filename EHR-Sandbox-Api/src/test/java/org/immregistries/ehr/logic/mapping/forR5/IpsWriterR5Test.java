package org.immregistries.ehr.logic.mapping.forR5;

import org.hl7.fhir.r5.model.Bundle;
import org.hl7.fhir.r5.model.Composition;
import org.hl7.fhir.r5.model.Immunization;
import org.hl7.fhir.r5.model.Organization;
import org.hl7.fhir.r5.model.Patient;
import org.hl7.fhir.r5.model.Practitioner;
import org.immregistries.ehr.api.entities.Clinician;
import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.VaccinationEvent;
import org.immregistries.ehr.api.entities.embedabbles.EhrIdentifier;
import org.immregistries.ehr.logic.ResourceIdentificationService;
import org.immregistries.ehr.logic.mapping.interfaces.IImmunizationMapper;
import org.immregistries.ehr.logic.mapping.interfaces.IPatientMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class IpsWriterR5Test {

    private static final String IMMUNIZATION_SYSTEM = "urn:ehr:immunizations";

    @Mock
    private OrganizationMapperR5 organizationMapperR5;
    @Mock
    private PatientMapperR5 patientMapperR5;
    @Mock
    private ImmunizationMapperR5 immunizationMapperR5;
    @Mock
    private PractitionerMapperR5 practitionerMapperR5;
    @Mock
    private ResourceIdentificationService resourceIdentificationService;
    @InjectMocks
    private IpsWriterR5 writer;

    private final Facility facility = new Facility();
    private EhrPatient ehrPatient;

    @BeforeEach
    void mappers() {
        ehrPatient = new EhrPatient();
        ehrPatient.setId(1);
        when(organizationMapperR5.toFhir(facility)).thenReturn(new Organization());
        when(patientMapperR5.toFhir(ehrPatient)).thenReturn(new Patient());
        when(resourceIdentificationService.getFacilityImmunizationIdentifierSystem(facility)).thenReturn(IMMUNIZATION_SYSTEM);
    }

    private static <T> List<T> entries(Bundle bundle, Class<T> type) {
        return bundle.getEntry().stream().map(Bundle.BundleEntryComponent::getResource).filter(type::isInstance).map(type::cast).toList();
    }

    private static String fullUrlOf(Bundle bundle, Class<?> type) {
        return bundle.getEntry().stream().filter(e -> type.isInstance(e.getResource())).findFirst().orElseThrow().getFullUrl();
    }

    private static Composition.SectionComponent immunizationSection(Composition composition) {
        return composition.getSection().stream().filter(s -> "11369-6".equals(s.getCode().getCodingFirstRep().getCode())).findFirst().orElseThrow();
    }

    @Test
    void aPatientWithoutMrnStillGetsASummary() {
        Bundle bundle = writer.ipsBundle(ehrPatient, facility);

        assertThat(bundle.getType()).isEqualTo(Bundle.BundleType.DOCUMENT);
        Composition composition = entries(bundle, Composition.class).get(0);
        assertThat(composition.hasIdentifier()).isFalse();
        assertThat(composition.getSubjectFirstRep().getReference()).isEqualTo(fullUrlOf(bundle, Patient.class));
        assertThat(composition.getCustodian().getReference()).isEqualTo(fullUrlOf(bundle, Organization.class));
        assertThat(entries(bundle, Patient.class).get(0).getManagingOrganization().getReference()).isEqualTo(fullUrlOf(bundle, Organization.class));
        assertThat(immunizationSection(composition).getEmptyReason().getCodingFirstRep().getCode()).isEqualTo("nilknown");
        assertThat(entries(bundle, Practitioner.class)).isEmpty();
    }

    @Test
    void theMrnIdentifiesTheComposition() {
        EhrIdentifier mrn = new EhrIdentifier();
        mrn.setType(IPatientMapper.MRN_TYPE_VALUE);
        mrn.setSystem("urn:ehr:mrn");
        mrn.setValue("MRN-1");
        ehrPatient.getIdentifiers().add(mrn);

        Composition composition = entries(writer.ipsBundle(ehrPatient, facility), Composition.class).get(0);

        assertThat(composition.getIdentifierFirstRep().getValue()).isEqualTo("MRN-1");
        assertThat(composition.getIdentifierFirstRep().getSystem()).isEqualTo("urn:ehr:mrn");
    }

    @Test
    void vaccinationsAreListedAndASharedClinicianIsAddedOnce() {
        Clinician clinician = new Clinician();
        clinician.setId(4);
        ehrPatient.setGeneralPractitioner(clinician);
        VaccinationEvent vaccinationEvent = new VaccinationEvent();
        vaccinationEvent.setId(2);
        vaccinationEvent.setAdministeringClinician(clinician);
        ehrPatient.getVaccinationEvents().add(vaccinationEvent);
        when(immunizationMapperR5.toFhir(vaccinationEvent, IMMUNIZATION_SYSTEM)).thenReturn(new Immunization());
        when(practitionerMapperR5.toFhir(clinician)).thenReturn(new Practitioner());
        when(immunizationMapperR5.fhirPerformer(clinician, IImmunizationMapper.ADMINISTERING)).thenReturn(new Immunization.ImmunizationPerformerComponent());

        Bundle bundle = writer.ipsBundle(ehrPatient, facility);

        assertThat(entries(bundle, Practitioner.class)).hasSize(1);
        Immunization immunization = entries(bundle, Immunization.class).get(0);
        assertThat(immunization.getPatient().getReference()).isEqualTo(fullUrlOf(bundle, Patient.class));
        assertThat(immunization.getPerformer()).hasSize(1);
        assertThat(immunization.getPerformerFirstRep().getActor().getReference()).isEqualTo(fullUrlOf(bundle, Practitioner.class));
        assertThat(entries(bundle, Patient.class).get(0).getGeneralPractitionerFirstRep().getReference()).isEqualTo(fullUrlOf(bundle, Practitioner.class));
        Composition.SectionComponent section = immunizationSection(entries(bundle, Composition.class).get(0));
        assertThat(section.getEntry()).extracting(r -> r.getReference()).containsExactly(fullUrlOf(bundle, Immunization.class));
        assertThat(section.hasEmptyReason()).isFalse();
    }
}
