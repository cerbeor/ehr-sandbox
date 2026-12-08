package org.immregistries.ehr.api.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.io.Serializable;
import java.util.Objects;

/** A group member's key: the group and the patient, as the group_members join table always had. */
@Embeddable
public class GroupMemberId implements Serializable {
    @Column(name = "group_id")
    private Integer groupId;
    @Column(name = "patient_id")
    private Integer patientId;

    public GroupMemberId() {
    }

    public GroupMemberId(Integer groupId, Integer patientId) {
        this.groupId = groupId;
        this.patientId = patientId;
    }

    public Integer getGroupId() {
        return groupId;
    }

    public void setGroupId(Integer groupId) {
        this.groupId = groupId;
    }

    public Integer getPatientId() {
        return patientId;
    }

    public void setPatientId(Integer patientId) {
        this.patientId = patientId;
    }

    @Override
    public boolean equals(Object o) {
        return o instanceof GroupMemberId other && Objects.equals(groupId, other.groupId) && Objects.equals(patientId, other.patientId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(groupId, patientId);
    }
}
