package org.immregistries.ehr.api.entities;

import jakarta.persistence.*;

import java.util.Date;

/**
 * A student's enrollment in a school class (a group with the code
 * SCHOOL_CLASS): the membership's period is the enrollment, plus the time in
 * the class's grade, the student's own school year when it differs from the
 * class's, and why the enrollment ended (which makes it inactive).
 */
@Entity
@Table(name = "school_enrollment")
/*
 * No foreign key to group_members: a database from before GroupMember has
 * that table's primary key as (patient_id, group_id), which a generated
 * "foreign key (group_id, patient_id) references group_members" would be
 * matched against column by column, refusing every enrollment. Hibernate
 * writes and deletes both rows of an enrollment together.
 */
@PrimaryKeyJoinColumns(value = {
        @PrimaryKeyJoinColumn(name = "group_id", referencedColumnName = "group_id"),
        @PrimaryKeyJoinColumn(name = "patient_id", referencedColumnName = "patient_id")},
        foreignKey = @ForeignKey(ConstraintMode.NO_CONSTRAINT))
public class SchoolEnrollment extends GroupMember {
    @Column(name = "grade_period_start")
    @Temporal(TemporalType.DATE)
    private Date gradePeriodStart;
    @Column(name = "grade_period_end")
    @Temporal(TemporalType.DATE)
    private Date gradePeriodEnd;
    /** The student's own school year; none means the class's. */
    @Column(name = "school_year_start")
    @Temporal(TemporalType.DATE)
    private Date schoolYearStart;
    @Column(name = "school_year_end")
    @Temporal(TemporalType.DATE)
    private Date schoolYearEnd;
    /** A code of the UI's exit reasons (transferred, graduated…), or any other text. */
    @Column(name = "exit_reason")
    private String exitReason;

    public SchoolEnrollment() {
    }

    public SchoolEnrollment(EhrGroup group, EhrPatient patient) {
        super(group, patient);
    }

    public Date getGradePeriodStart() {
        return gradePeriodStart;
    }

    public void setGradePeriodStart(Date gradePeriodStart) {
        this.gradePeriodStart = gradePeriodStart;
    }

    public Date getGradePeriodEnd() {
        return gradePeriodEnd;
    }

    public void setGradePeriodEnd(Date gradePeriodEnd) {
        this.gradePeriodEnd = gradePeriodEnd;
    }

    public Date getSchoolYearStart() {
        return schoolYearStart;
    }

    public void setSchoolYearStart(Date schoolYearStart) {
        this.schoolYearStart = schoolYearStart;
    }

    public Date getSchoolYearEnd() {
        return schoolYearEnd;
    }

    public void setSchoolYearEnd(Date schoolYearEnd) {
        this.schoolYearEnd = schoolYearEnd;
    }

    public String getExitReason() {
        return exitReason;
    }

    public void setExitReason(String exitReason) {
        this.exitReason = exitReason;
    }

    /** Copies the enrollment's fields from `other`, and its school ones when it is an enrollment too. */
    @Override
    public void copyMembershipFrom(GroupMember other) {
        super.copyMembershipFrom(other);
        if (other instanceof SchoolEnrollment enrollment) {
            this.gradePeriodStart = enrollment.gradePeriodStart;
            this.gradePeriodEnd = enrollment.gradePeriodEnd;
            this.schoolYearStart = enrollment.schoolYearStart;
            this.schoolYearEnd = enrollment.schoolYearEnd;
            this.exitReason = enrollment.exitReason;
        }
    }
}
