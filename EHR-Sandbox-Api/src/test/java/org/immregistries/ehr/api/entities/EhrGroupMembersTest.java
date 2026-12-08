package org.immregistries.ehr.api.entities;

import org.junit.jupiter.api.Test;

import java.util.Date;

import static org.assertj.core.api.Assertions.assertThat;

/** A group's memberships: a plain one, or a school class's enrollment, and what an update keeps. */
class EhrGroupMembersTest {

    private static EhrPatient patient(int id) {
        EhrPatient patient = new EhrPatient();
        patient.setId(id);
        return patient;
    }

    private static EhrGroup group(int id, String code) {
        EhrGroup group = new EhrGroup();
        group.setId(id);
        group.setCode(code);
        return group;
    }

    @Test
    void aSchoolClassEnrollsItsMembersOtherGroupsDoNot() {
        assertThat(group(1, EhrGroup.SCHOOL_CLASS_CODE).newMember(patient(5))).isInstanceOf(SchoolEnrollment.class);
        assertThat(group(1, "cohort").newMember(patient(5))).isExactlyInstanceOf(GroupMember.class);
    }

    @Test
    void listsTheMembersPatientsInIdOrderOncePerPatient() {
        EhrGroup group = group(1, null);
        group.addMember(group.newMember(patient(9)));
        group.addMember(group.newMember(patient(4)));
        group.addMember(group.newMember(patient(9)));

        assertThat(group.getPatientList()).extracting(EhrPatient::getId).containsExactly(4, 9);
        assertThat(group.member(4)).isPresent();
        assertThat(group.member(4).get().getId()).isEqualTo(new GroupMemberId(1, 4));
    }

    @Test
    void anUpdateKeepsTheOldEnrollmentsAddsTheNewMembersAndDropsTheOthers() {
        EhrGroup old = group(1, EhrGroup.SCHOOL_CLASS_CODE);
        SchoolEnrollment ada = (SchoolEnrollment) old.addMember(old.newMember(patient(4)));
        ada.setExitReason("moved");
        ada.setPeriodStart(new Date(1L));
        old.addMember(old.newMember(patient(7)));

        EhrGroup update = group(1, EhrGroup.SCHOOL_CLASS_CODE);
        update.setId(null); // as a mapper builds it, before the id is set
        GroupMember adaAgain = update.addMember(update.newMember(patient(4)));
        adaAgain.setInactive(true);
        update.addMember(update.newMember(patient(8)));
        update.setId(1);

        update.keepMembershipsOf(old);

        assertThat(update.getMembers()).extracting(GroupMember::getPatientId).containsExactly(4, 8);
        GroupMember kept = update.member(4).get();
        assertThat(kept).isSameAs(ada);
        assertThat(((SchoolEnrollment) kept).getExitReason()).isEqualTo("moved");
        assertThat(kept.getPeriodStart()).isEqualTo(new Date(1L)); // the update had no period
        assertThat(kept.getInactive()).isTrue(); // the update's inactive wins
        assertThat(update.member(8).get().getId()).isEqualTo(new GroupMemberId(1, 8));
    }

    @Test
    void copiesAnEnrollmentsFieldsButOnlyTheMembershipsIntoAPlainMember() {
        SchoolEnrollment fields = new SchoolEnrollment();
        fields.setPeriodEnd(new Date(2L));
        fields.setExitReason("graduated");
        fields.setGradePeriodStart(new Date(3L));

        SchoolEnrollment enrollment = new SchoolEnrollment();
        enrollment.copyMembershipFrom(fields);
        GroupMember plain = new GroupMember();
        plain.copyMembershipFrom(fields);

        assertThat(enrollment.getExitReason()).isEqualTo("graduated");
        assertThat(enrollment.getGradePeriodStart()).isEqualTo(new Date(3L));
        assertThat(plain.getPeriodEnd()).isEqualTo(new Date(2L));
    }
}
