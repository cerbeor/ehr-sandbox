package org.immregistries.ehr.api.controllers;

import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.immregistries.ehr.api.entities.*;
import org.immregistries.ehr.api.entities.embedabbles.EhrGroupCharacteristic;
import org.immregistries.ehr.api.repositories.EhrGroupRepository;
import org.immregistries.ehr.api.repositories.EhrPatientRepository;
import org.immregistries.ehr.logic.SchoolMessagePrinter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import java.util.Date;
import java.util.LinkedHashSet;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** $add enrolls a school class's students for the class's year; $enrollment sets a member's fields. */
@ExtendWith(MockitoExtension.class)
class GroupEnrollmentEndpointTest {

    @Mock
    EhrGroupRepository ehrGroupRepository;
    @Mock
    EhrPatientRepository ehrPatientRepository;
    @Mock
    EntityManager entityManager;
    @InjectMocks
    EhrGroupController controller;

    private final Facility facility = new Facility();
    private EhrGroup schoolClass;
    private final EhrPatient ada = new EhrPatient();

    @BeforeEach
    void setUp() {
        facility.setId(2);
        ada.setId(8);
        schoolClass = new EhrGroup();
        schoolClass.setId(5);
        schoolClass.setFacility(facility);
        schoolClass.setCode(EhrGroup.SCHOOL_CLASS_CODE);
        lenient().when(ehrGroupRepository.save(any(EhrGroup.class))).thenAnswer(call -> call.getArgument(0));
    }

    private static Date date(long time) {
        return new Date(time);
    }

    @Test
    void addEnrollsAStudentForTheClasssSchoolYear() {
        EhrGroupCharacteristic year = new EhrGroupCharacteristic();
        year.setCodeSystem(SchoolMessagePrinter.SCHOOL_CLASS_SYSTEM);
        year.setCodeValue(SchoolMessagePrinter.SCHOOL_YEAR);
        year.setPeriodStart(date(1000));
        year.setPeriodEnd(date(2000));
        schoolClass.setEhrGroupCharacteristics(new LinkedHashSet<>(Set.of(year)));
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(schoolClass));
        when(ehrPatientRepository.findByFacilityIdAndId(2, 8)).thenReturn(Optional.of(ada));

        EhrGroup saved = controller.add(5, 8);

        GroupMember member = saved.member(8).orElseThrow();
        assertThat(member).isInstanceOf(SchoolEnrollment.class);
        assertThat(member.getPeriodStart()).isEqualTo(date(1000));
        assertThat(member.getPeriodEnd()).isEqualTo(date(2000));
    }

    @Test
    void addingAMemberTwiceKeepsTheFirstMembership() {
        SchoolEnrollment first = (SchoolEnrollment) schoolClass.addMember(schoolClass.newMember(ada));
        first.setExitReason("moved");
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(schoolClass));
        when(ehrPatientRepository.findByFacilityIdAndId(2, 8)).thenReturn(Optional.of(ada));

        EhrGroup saved = controller.add(5, 8);

        assertThat(saved.getMembers()).containsExactly(first);
        assertThat(((SchoolEnrollment) saved.member(8).get()).getExitReason()).isEqualTo("moved");
    }

    @Test
    void removeDropsTheMembership() {
        schoolClass.addMember(schoolClass.newMember(ada));
        when(ehrGroupRepository.findById(5)).thenReturn(Optional.of(schoolClass));
        when(ehrPatientRepository.findByFacilityIdAndId(2, 8)).thenReturn(Optional.of(ada));

        EhrGroup saved = controller.remove_member(5, 8);

        assertThat(saved.getMembers()).isEmpty();
    }

    @Test
    void setsTheEnrollmentsFieldsAndAnExitMakesItInactive() {
        schoolClass.addMember(schoolClass.newMember(ada));
        when(ehrGroupRepository.findByFacilityIdAndId(2, 5)).thenReturn(Optional.of(schoolClass));
        SchoolEnrollment fields = new SchoolEnrollment();
        fields.setPeriodStart(date(1000));
        fields.setGradePeriodEnd(date(3000));
        fields.setSchoolYearStart(date(500));
        fields.setExitReason("graduated");

        EhrGroup saved = controller.enrollment(2, 5, 8, fields);

        SchoolEnrollment enrollment = (SchoolEnrollment) saved.member(8).orElseThrow();
        assertThat(enrollment.getPeriodStart()).isEqualTo(date(1000));
        assertThat(enrollment.getGradePeriodEnd()).isEqualTo(date(3000));
        assertThat(enrollment.getSchoolYearStart()).isEqualTo(date(500));
        assertThat(enrollment.getExitReason()).isEqualTo("graduated");
        assertThat(enrollment.getInactive()).isTrue();
        verifyNoInteractions(entityManager);
    }

    @Test
    void aPlainMembershipOfAClassBecomesAnEnrollment() {
        schoolClass.getMembers().add(new GroupMember(schoolClass, ada));
        EhrGroup reread = new EhrGroup();
        reread.setId(5);
        reread.setCode(EhrGroup.SCHOOL_CLASS_CODE);
        SchoolEnrollment enrollment = (SchoolEnrollment) reread.addMember(reread.newMember(ada));
        when(ehrGroupRepository.findByFacilityIdAndId(2, 5)).thenReturn(Optional.of(schoolClass), Optional.of(reread));
        Query insert = mock(Query.class, RETURNS_SELF);
        when(entityManager.createNativeQuery("insert into school_enrollment (group_id, patient_id) values (?1, ?2)")).thenReturn(insert);
        SchoolEnrollment fields = new SchoolEnrollment();
        fields.setGradePeriodStart(date(1000));

        EhrGroup saved = controller.enrollment(2, 5, 8, fields);

        verify(insert).setParameter(1, 5);
        verify(insert).setParameter(2, 8);
        verify(insert).executeUpdate();
        verify(entityManager).clear();
        assertThat(saved).isSameAs(reread);
        assertThat(saved.member(8).orElseThrow()).isSameAs(enrollment);
        assertThat(enrollment.getGradePeriodStart()).isEqualTo(date(1000));
    }

    @Test
    void aPlainGroupsMemberGetsOnlyAPeriod() {
        EhrGroup cohort = new EhrGroup();
        cohort.setId(6);
        GroupMember member = cohort.addMember(cohort.newMember(ada));
        when(ehrGroupRepository.findByFacilityIdAndId(2, 6)).thenReturn(Optional.of(cohort));
        SchoolEnrollment fields = new SchoolEnrollment();
        fields.setPeriodEnd(date(4000));
        fields.setExitReason("moved");

        EhrGroup saved = controller.enrollment(2, 6, 8, fields);

        assertThat(saved.member(8).orElseThrow()).isSameAs(member).isExactlyInstanceOf(GroupMember.class);
        assertThat(member.getPeriodEnd()).isEqualTo(date(4000));
        assertThat(member.getInactive()).isNull();
    }

    @Test
    void refusesAPatientWhoIsNotAMember() {
        when(ehrGroupRepository.findByFacilityIdAndId(2, 5)).thenReturn(Optional.of(schoolClass));

        assertThatThrownBy(() -> controller.enrollment(2, 5, 8, new SchoolEnrollment()))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Not a member");
    }
}
