package org.immregistries.ehr.logic.mapping.forR4;

import org.hl7.fhir.r4.model.CodeableConcept;
import org.hl7.fhir.r4.model.Group;
import org.hl7.fhir.r4.model.Period;
import org.hl7.fhir.r4.model.Reference;
import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.GroupMember;
import org.immregistries.ehr.api.entities.SchoolEnrollment;
import org.immregistries.ehr.api.entities.embedabbles.EhrIdentifier;
import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.immregistries.ehr.api.repositories.EhrPatientRepository;
import org.immregistries.ehr.logic.ResourceIdentificationService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Date;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.ArgumentMatchers.same;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GroupMapperR4Test {

    @Mock
    private ResourceIdentificationService resourceIdentificationService;
    @Mock
    private EhrPatientRepository ehrPatientRepository;
    @InjectMocks
    private GroupMapperR4 mapper;

    private final Facility facility = new Facility();

    private static Group group(String... references) {
        Group group = new Group();
        group.setName("Group R4");
        for (String reference : references) {
            group.addMember().setEntity(new Reference(reference));
        }
        return group;
    }

    private static EhrPatient patient(int id) {
        EhrPatient patient = new EhrPatient();
        patient.setId(id);
        return patient;
    }

    @Test
    void membersThatDoNotResolveAreLeftOut() {
        when(resourceIdentificationService.getLocalPatientId(any(Reference.class), isNull(), same(facility)))
                .thenAnswer(call -> "Patient/5".equals(call.<Reference>getArgument(0).getReference()) ? 5 : null);
        when(ehrPatientRepository.findAllById(Set.of(5))).thenReturn(List.of(patient(5)));

        EhrGroup ehrGroup = mapper.toEhrGroup(group("Patient/5", "Patient/987654"), facility, null);

        assertThat(ehrGroup.getPatientList()).extracting(EhrPatient::getId).containsExactly(5);
        assertThat(ehrGroup.getName()).isEqualTo("Group R4");
        assertThat(ehrGroup.getFacility()).isSameAs(facility);
        assertThat(ehrGroup.getImmunizationRegistry()).isNull();
    }

    @Test
    void noResolvedMemberMeansNoPatientQuery() {
        when(resourceIdentificationService.getLocalPatientId(any(Reference.class), isNull(), same(facility))).thenReturn(null);

        EhrGroup ehrGroup = mapper.toEhrGroup(group("Patient/987654"), facility, null);

        verify(ehrPatientRepository, never()).findAllById(any());
        assertThat(ehrGroup.getPatientList()).isNullOrEmpty();
    }

    @Test
    void anIisGroupResolvesMembersThroughThatIis() {
        ImmunizationRegistry registry = new ImmunizationRegistry();
        when(resourceIdentificationService.getLocalPatientId(any(Reference.class), same(registry), same(facility))).thenReturn(41);
        when(ehrPatientRepository.findAllById(Set.of(41))).thenReturn(List.of(patient(41)));

        EhrGroup ehrGroup = mapper.toEhrGroup(group("Patient/5"), facility, registry);

        assertThat(ehrGroup.getPatientList()).extracting(EhrPatient::getId).containsExactly(41);
        assertThat(ehrGroup.getImmunizationRegistry()).isSameAs(registry);
    }

    @Test
    void aMembersPeriodAndInactiveComeIn() {
        Group group = group("Patient/5");
        Date start = new Date(1_788_000_000_000L);
        group.getMemberFirstRep().setPeriod(new Period().setStart(start)).setInactive(true);
        when(resourceIdentificationService.getLocalPatientId(any(Reference.class), isNull(), same(facility))).thenReturn(5);
        when(ehrPatientRepository.findAllById(Set.of(5))).thenReturn(List.of(patient(5)));

        EhrGroup ehrGroup = mapper.toEhrGroup(group, facility, null);

        GroupMember member = ehrGroup.getMembers().iterator().next();
        assertThat(member.getPeriodStart()).isEqualTo(start);
        assertThat(member.getPeriodEnd()).isNull();
        assertThat(member.getInactive()).isTrue();
    }

    @Test
    void aSchoolClassesMembersAreEnrollments() {
        Group group = group("Patient/5");
        group.setCode(new CodeableConcept().setText(EhrGroup.SCHOOL_CLASS_CODE));
        when(resourceIdentificationService.getLocalPatientId(any(Reference.class), isNull(), same(facility))).thenReturn(5);
        when(ehrPatientRepository.findAllById(Set.of(5))).thenReturn(List.of(patient(5)));

        EhrGroup ehrGroup = mapper.toEhrGroup(group, facility, null);

        assertThat(ehrGroup.getMembers()).hasOnlyElementsOfType(SchoolEnrollment.class);
    }

    @Test
    void aMembersPeriodAndInactiveGoOut() {
        facility.setId(1);
        EhrGroup ehrGroup = new EhrGroup();
        ehrGroup.setFacility(facility);
        EhrPatient ada = patient(5);
        EhrIdentifier mrn = new EhrIdentifier();
        mrn.setType("MR");
        mrn.setValue("MRN-5");
        ada.getIdentifiers().add(mrn);
        Date end = new Date(1_790_000_000_000L);
        GroupMember member = ehrGroup.addMember(ehrGroup.newMember(ada));
        member.setPeriodEnd(end);
        member.setInactive(false);
        ehrGroup.addMember(ehrGroup.newMember(patient(6))).getPatient().getIdentifiers().add(mrn);

        Group group = mapper.toFhir(ehrGroup);

        assertThat(group.getMember()).hasSize(2);
        assertThat(group.getMember().get(0).getPeriod().getEnd()).isEqualTo(end);
        assertThat(group.getMember().get(0).getInactive()).isFalse();
        assertThat(group.getMember().get(1).hasPeriod()).isFalse();
        assertThat(group.getMember().get(1).hasInactive()).isFalse();
    }
}
