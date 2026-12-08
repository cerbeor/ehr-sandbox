package org.immregistries.ehr.api.entities;

import com.fasterxml.jackson.annotation.*;
import jakarta.persistence.*;
import org.immregistries.ehr.api.entities.embedabbles.EhrGroupCharacteristic;
import org.immregistries.ehr.api.entities.embedabbles.EhrIdentifier;

import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

@Entity
@Table(name = "ehr_group", indexes = {
        @Index(name = "facility_id", columnList = "facility_id")
})
@JsonIdentityInfo(
        generator = ObjectIdGenerators.PropertyGenerator.class,
        property = "id",
        scope = EhrGroup.class)
public class EhrGroup extends EhrEntity {
    /** The code marking a school class, whose members are SchoolEnrollments. */
    public static final String SCHOOL_CLASS_CODE = "SCHOOL_CLASS";

    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    @Column(name = "group_id", nullable = false)
    private Integer id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "facility_id", nullable = false)
//    @JsonBackReference("facility-groups")
//    @JsonIgnore
    @JsonIdentityReference(alwaysAsId = false)
    private Facility facility;
    @Column(name = "name", nullable = false)
    private String name;
    @Column(name = "description")
    private String description;
    @Column(name = "group_type")
    private String type;
    @Column(name = "code")
    private String code;
    @ManyToOne
    @JoinColumn(name = "immunization_registry_id")
    private ImmunizationRegistry immunizationRegistry;

    /**
     * The memberships, SchoolEnrollments for a school class. Saved with the
     * group; one dropped from the set is deleted. Read only in JSON: members
     * change through $add, $remove and $enrollment.
     */
    @OneToMany(mappedBy = "group", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    @OrderBy("id.patientId")
    private Set<GroupMember> members = new LinkedHashSet<>();

    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "group_characteristics", joinColumns = @JoinColumn(name = "group_id"))
    @OrderBy("characteristic_code_value")
    private Set<EhrGroupCharacteristic> ehrGroupCharacteristics = new LinkedHashSet<>();


    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "group_identifiers", joinColumns = @JoinColumn(name = "group_id"))
    @OrderBy("identifier_type")
    private Set<EhrIdentifier> identifiers = new LinkedHashSet<>();

    public Set<EhrGroupCharacteristic> getEhrGroupCharacteristics() {
        return ehrGroupCharacteristics;
    }

    public void setEhrGroupCharacteristics(Set<EhrGroupCharacteristic> ehrGroupCharacteristics) {
        this.ehrGroupCharacteristics = ehrGroupCharacteristics;
    }

    public Integer getId() {
        return id;
    }

    public void setId(Integer id) {
        this.id = id;
    }

    public Facility getFacility() {
        return facility;
    }

    @JsonIgnore
    public void setFacility(Facility facility) {
        this.facility = facility;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    /** The members' patients, in patient id order: the API's former list, kept as is. */
    @JsonProperty(value = "patientList", access = JsonProperty.Access.READ_ONLY)
    public Set<EhrPatient> getPatientList() {
        return members.stream()
                .map(GroupMember::getPatient)
                .filter(Objects::nonNull)
                .sorted(Comparator.comparing(EhrPatient::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    public Set<GroupMember> getMembers() {
        return members;
    }

    public void setMembers(Set<GroupMember> members) {
        this.members = members;
    }

    public Optional<GroupMember> member(Integer patientId) {
        return members.stream().filter(m -> Objects.equals(m.getPatientId(), patientId)).findFirst();
    }

    @JsonIgnore
    public boolean isSchoolClass() {
        return SCHOOL_CLASS_CODE.equals(code);
    }

    /** A new membership of `patient` in this group: an enrollment for a school class. */
    public GroupMember newMember(EhrPatient patient) {
        return isSchoolClass() ? new SchoolEnrollment(this, patient) : new GroupMember(this, patient);
    }

    /** Adds `member` to this group, which it now belongs to. */
    public GroupMember addMember(GroupMember member) {
        member.setGroup(this);
        members.add(member);
        return member;
    }

    /**
     * Before saving this group over `old`, the same group (a FHIR update, a
     * PUT): each member still there keeps its old membership, whose fields
     * this one's overrides only where it has some (a FHIR member's period);
     * the others become the group's new members, and old ones not here are
     * dropped.
     */
    public void keepMembershipsOf(EhrGroup old) {
        Set<GroupMember> kept = new LinkedHashSet<>();
        for (GroupMember member : members) {
            Optional<GroupMember> previous = old.member(member.getPatientId());
            if (previous.isPresent()) {
                GroupMember oldMember = previous.get();
                if (member.getPeriodStart() != null || member.getPeriodEnd() != null) {
                    oldMember.setPeriodStart(member.getPeriodStart());
                    oldMember.setPeriodEnd(member.getPeriodEnd());
                }
                if (member.getInactive() != null) {
                    oldMember.setInactive(member.getInactive());
                }
                kept.add(oldMember);
            } else {
                member.getId().setGroupId(old.getId());
                kept.add(member);
            }
        }
        members = kept;
    }

    public ImmunizationRegistry getImmunizationRegistry() {
        return immunizationRegistry;
    }

    public void setImmunizationRegistry(ImmunizationRegistry immunizationRegistry) {
        this.immunizationRegistry = immunizationRegistry;
    }

    public Set<EhrIdentifier> getIdentifiers() {
        return identifiers;
    }

    public void setIdentifiers(Set<EhrIdentifier> identifiers) {
        this.identifiers = identifiers;
    }
}