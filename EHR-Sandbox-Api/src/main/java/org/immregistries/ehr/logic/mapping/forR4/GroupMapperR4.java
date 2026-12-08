package org.immregistries.ehr.logic.mapping.forR4;

import org.hl7.fhir.instance.model.api.IBaseResource;
import org.hl7.fhir.r4.model.*;
import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.GroupMember;
import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.immregistries.ehr.api.entities.embedabbles.EhrGroupCharacteristic;
import org.immregistries.ehr.api.entities.embedabbles.EhrIdentifier;
import org.immregistries.ehr.api.repositories.EhrPatientRepository;
import org.immregistries.ehr.logic.ResourceIdentificationService;
import org.immregistries.ehr.logic.mapping.MappingHelper;
import org.immregistries.ehr.logic.mapping.interfaces.IGroupMapper;
import org.immregistries.ehr.logic.mapping.interfaces.IOrganizationMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

@Service("groupMapperR4")
public class GroupMapperR4 implements IGroupMapper<Group> {

    @Autowired
    private ResourceIdentificationService resourceIdentificationService;

    @Autowired
    private EhrPatientRepository ehrPatientRepository;

    public EhrGroup toEhrGroup(Group group) {
        EhrGroup ehrGroup = new EhrGroup();
        ehrGroup.setName(group.getName());
        ehrGroup.setCode(group.getCode().getText());
//        ehrGroup.setDescription(group.getDescription());
        Set<EhrGroupCharacteristic> ehrGroupCharacteristicSet = new HashSet<>(group.getCharacteristic().size());
        ehrGroup.setEhrGroupCharacteristics(ehrGroupCharacteristicSet);
        for (Group.GroupCharacteristicComponent characteristicComponent : group.getCharacteristic()) {
            EhrGroupCharacteristic ehrGroupCharacteristic = new EhrGroupCharacteristic();
            ehrGroupCharacteristic.setValue(((CodeableConcept) characteristicComponent.getValue()).getCodingFirstRep().getCode());
            if (characteristicComponent.getCode().hasCoding()) {
                ehrGroupCharacteristic.setCodeSystem(characteristicComponent.getCode().getCodingFirstRep().getSystem());
                ehrGroupCharacteristic.setCodeValue(characteristicComponent.getCode().getCodingFirstRep().getCode());
            }
            ehrGroupCharacteristic.setExclude(characteristicComponent.getExclude());
            if (characteristicComponent.getPeriod() != null) {
                ehrGroupCharacteristic.setPeriodStart(characteristicComponent.getPeriod().getStart());
                ehrGroupCharacteristic.setPeriodEnd(characteristicComponent.getPeriod().getEnd());
            }
            ehrGroupCharacteristicSet.add(ehrGroupCharacteristic);
        }

        return ehrGroup;
    }

    public EhrGroup toEhrGroup(Group group, Facility facility, ImmunizationRegistry immunizationRegistry) {
        EhrGroup ehrGroup = toEhrGroup(group);
        ehrGroup.setFacility(facility);
        ehrGroup.setImmunizationRegistry(immunizationRegistry);
        // Each resolved patient's member component (the first, when listed twice), for its period and inactive.
        Map<Integer, Group.GroupMemberComponent> components = new LinkedHashMap<>(group.getMember().size());
        for (Group.GroupMemberComponent g : group.getMember()) {
            Integer id = resourceIdentificationService.getLocalPatientId(g.getEntity(), immunizationRegistry, facility);
            if (id != null) { // an unresolved member is left out (findAllById refuses null)
                components.putIfAbsent(id, g);
            }
        }
        if (!components.isEmpty()) {
            for (EhrPatient patient : ehrPatientRepository.findAllById(components.keySet())) {
                Group.GroupMemberComponent component = components.get(patient.getId());
                GroupMember member = ehrGroup.addMember(ehrGroup.newMember(patient));
                if (component != null && component.hasPeriod()) {
                    member.setPeriodStart(component.getPeriod().getStart());
                    member.setPeriodEnd(component.getPeriod().getEnd());
                }
                if (component != null && component.hasInactive()) {
                    member.setInactive(component.getInactive());
                }
            }
        }
        for (Identifier identifier : group.getIdentifier()) {
            ehrGroup.getIdentifiers().add(new EhrIdentifier(identifier));
        }
        return ehrGroup;
    }

    public Group toFhir(EhrGroup ehrGroup) {
        Group group = new Group();
        group.setType(Group.GroupType.PERSON);
        group.setActive(true);

        group.setName(ehrGroup.getName());
        group.setCode(new CodeableConcept().setText(ehrGroup.getCode()));

        for (EhrIdentifier ehrIdentifier : ehrGroup.getIdentifiers()
        ) {
            group.addIdentifier(ehrIdentifier.toR4());
        }


//        group.setDescription(ehrGroup.getDescription());
        group.setManagingEntity(new Reference().setType(MappingHelper.ORGANIZATION).setIdentifier(IOrganizationMapper.facilityIdToEhrIdentifier(ehrGroup.getFacility()).toR4()));
//        Hibernate.initialize(ehrGroup.getEhrGroupCharacteristics());
        if (ehrGroup.getEhrGroupCharacteristics() != null) {
            for (EhrGroupCharacteristic ehrGroupCharacteristic : ehrGroup.getEhrGroupCharacteristics()) {
                Group.GroupCharacteristicComponent groupCharacteristicComponent = group.addCharacteristic();
                groupCharacteristicComponent.setValue(new CodeableConcept(new Coding(null, ehrGroupCharacteristic.getValue(), null)).setText(ehrGroupCharacteristic.getValue()))
                        .setCode(new CodeableConcept(new Coding().setSystem(ehrGroupCharacteristic.getCodeSystem()).setCode(ehrGroupCharacteristic.getCodeValue())))
                        .setPeriod(new Period().setEnd(ehrGroupCharacteristic.getPeriodEnd()).setStart(ehrGroupCharacteristic.getPeriodStart()));
                if (Objects.nonNull(ehrGroupCharacteristic.getExclude())) {
                    groupCharacteristicComponent.setExclude(ehrGroupCharacteristic.getExclude());
                }
            }
        }
        for (GroupMember member : ehrGroup.getMembers()) {
            EhrPatient patient = member.getPatient();
            if (patient == null) {
                continue;
            }
            EhrIdentifier ehrIdentifier = patient.getMrnEhrIdentifier();
            Group.GroupMemberComponent component = group.addMember().setEntity(new Reference()
                    .setIdentifier(ehrIdentifier.toR4()));
            if (member.getPeriodStart() != null || member.getPeriodEnd() != null) {
                component.setPeriod(new Period().setStart(member.getPeriodStart()).setEnd(member.getPeriodEnd()));
            }
            if (member.getInactive() != null) {
                component.setInactive(member.getInactive());
            }
        }

        return group;
    }

    public EhrIdentifier extractGroupIdentifier(IBaseResource iBaseResource) {
        Group group = (Group) iBaseResource;
        return new EhrIdentifier(group.getIdentifierFirstRep());
    }


}
