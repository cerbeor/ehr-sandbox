package org.immregistries.ehr.api.entities;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;

import java.util.Date;
import java.util.Objects;

/**
 * A patient's membership in a group, as FHIR's Group.member: the period the
 * patient was in the group, and whether the membership is inactive. A school
 * class's members are SchoolEnrollments, which add the school's own fields
 * (joined inheritance: this table, plus school_enrollment for those).
 *
 * The table is the former bare join table, so existing memberships stay, as
 * plain members.
 */
@Entity
@Table(name = "group_members")
@Inheritance(strategy = InheritanceType.JOINED)
public class GroupMember extends EhrEntity {
    @EmbeddedId
    @JsonIgnore
    private GroupMemberId id = new GroupMemberId();

    @MapsId("groupId")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "group_id")
    @JsonIgnore
    private EhrGroup group;

    @MapsId("patientId")
    @ManyToOne(optional = false)
    @JoinColumn(name = "patient_id")
    @JsonIgnore
    private EhrPatient patient;

    /** When the patient was in the group: for a school class, the enrollment. */
    @Column(name = "period_start")
    @Temporal(TemporalType.DATE)
    private Date periodStart;
    @Column(name = "period_end")
    @Temporal(TemporalType.DATE)
    private Date periodEnd;
    @Column(name = "inactive")
    private Boolean inactive;

    public GroupMember() {
    }

    public GroupMember(EhrGroup group, EhrPatient patient) {
        setGroup(group);
        setPatient(patient);
    }

    /** The member's patient, by id: the group's patientList carries the patients themselves. */
    @JsonProperty(value = "patientId", access = JsonProperty.Access.READ_ONLY)
    public Integer getPatientId() {
        return patient != null ? patient.getId() : id.getPatientId();
    }

    public GroupMemberId getId() {
        return id;
    }

    public void setId(GroupMemberId id) {
        this.id = id;
    }

    public EhrGroup getGroup() {
        return group;
    }

    public void setGroup(EhrGroup group) {
        this.group = group;
        this.id.setGroupId(group != null ? group.getId() : null);
    }

    public EhrPatient getPatient() {
        return patient;
    }

    public void setPatient(EhrPatient patient) {
        this.patient = patient;
        this.id.setPatientId(patient != null ? patient.getId() : null);
    }

    public Date getPeriodStart() {
        return periodStart;
    }

    public void setPeriodStart(Date periodStart) {
        this.periodStart = periodStart;
    }

    public Date getPeriodEnd() {
        return periodEnd;
    }

    public void setPeriodEnd(Date periodEnd) {
        this.periodEnd = periodEnd;
    }

    public Boolean getInactive() {
        return inactive;
    }

    public void setInactive(Boolean inactive) {
        this.inactive = inactive;
    }

    /** Copies the membership's own fields (not its group nor patient) from `other`. */
    public void copyMembershipFrom(GroupMember other) {
        this.periodStart = other.periodStart;
        this.periodEnd = other.periodEnd;
        this.inactive = other.inactive;
    }

    /** One membership per patient in a group: equal when for the same patient of the same group. */
    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof GroupMember other)) return false;
        boolean sameGroup = group == other.group
                || (id.getGroupId() != null && Objects.equals(id.getGroupId(), other.id.getGroupId()));
        return sameGroup && Objects.equals(getPatientId(), other.getPatientId());
    }

    @Override
    public int hashCode() {
        return Objects.hashCode(getPatientId());
    }
}
