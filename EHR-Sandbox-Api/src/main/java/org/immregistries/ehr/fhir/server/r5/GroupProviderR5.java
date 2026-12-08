package org.immregistries.ehr.fhir.server.r5;

import jakarta.transaction.Transactional;
import ca.uhn.fhir.rest.server.exceptions.ResourceNotFoundException;
import org.immregistries.ehr.fhir.server.FhirRequestSourceService;
import ca.uhn.fhir.rest.annotation.ResourceParam;
import ca.uhn.fhir.rest.annotation.Update;
import org.hl7.fhir.r5.model.IdType;
import ca.uhn.fhir.rest.annotation.Create;
import ca.uhn.fhir.rest.annotation.IdParam;
import ca.uhn.fhir.rest.api.MethodOutcome;
import ca.uhn.fhir.rest.client.api.IGenericClient;
import ca.uhn.fhir.rest.server.servlet.ServletRequestDetails;
import org.hl7.fhir.r5.model.Bundle;
import org.hl7.fhir.r5.model.Group;
import org.hl7.fhir.r5.model.ResourceType;
import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.entities.EhrUtils;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.immregistries.ehr.api.entities.embedabbles.EhrIdentifier;
import org.immregistries.ehr.api.repositories.EhrGroupRepository;
import org.immregistries.ehr.api.repositories.FacilityRepository;
import org.immregistries.ehr.fhir.server.IGroupProvider;
import org.immregistries.ehr.logic.mapping.forR5.GroupMapperR5;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Controller;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;


@Controller
public class GroupProviderR5 implements IGroupProvider<Group>, EhrFhirProviderR5<Group> {
    private static final Logger logger = LoggerFactory.getLogger(GroupProviderR5.class);
    @Autowired
    private FhirRequestSourceService requestSource;

    @Override
    public Class<Group> getResourceType() {
        return Group.class;
    }

    public ResourceType getResourceName() {
        return ResourceType.Group;
    }

    @Autowired
    private FacilityRepository facilityRepository;
    @Autowired
    EhrGroupRepository ehrGroupRepository;
    @Autowired
    GroupMapperR5 groupMapperR5;


    /**
     * PUT [facility]/Group/[id] (see {@link FhirRequestSourceService}): an IIS push
     * matches the group by name for that registry. A user's own call replaces the
     * facility's group named by the URL id (404 otherwise), keeping its registry;
     * members are the facility's patients the body references (local ids or
     * identifiers), the others are left out.
     */
    @Update
    @Transactional
    public MethodOutcome update(@IdParam IdType theId, @ResourceParam Group group, ServletRequestDetails requestDetails) {
        Optional<ImmunizationRegistry> registry = requestSource.pushingRegistry(requestDetails);
        Facility facility = requestSource.facility(requestDetails);
        if (registry.isPresent()) {
            return update(group, facility, registry.get());
        }
        EhrGroup old = ehrGroupRepository.findByFacilityIdAndId(facility.getId(), FhirRequestSourceService.localId(theId))
                .orElseThrow(() -> new ResourceNotFoundException(theId));
        EhrGroup ehrGroup = groupMapperR5.toEhrGroup(group, facility, null);
        ehrGroup.setImmunizationRegistry(old.getImmunizationRegistry());
        ehrGroup.setId(old.getId());
        ehrGroup.keepMembershipsOf(old);
        ehrGroup = ehrGroupRepository.save(ehrGroup);
        return new MethodOutcome()
                .setId(new IdType().setValue(EhrUtils.convert(ehrGroup.getId())))
                .setResource(groupMapperR5.toFhir(ehrGroup));
    }

    public MethodOutcome update(@ResourceParam Group group, ServletRequestDetails requestDetails, ImmunizationRegistry immunizationRegistry) {
        Facility facility = requestSource.facility(requestDetails);
        return update(group, facility, immunizationRegistry);
    }

    public MethodOutcome update(@ResourceParam Group group, Facility facility, ImmunizationRegistry immunizationRegistry) {
        Optional<EhrGroup> old = ehrGroupRepository.findByFacilityIdAndImmunizationRegistryIdAndName(facility.getId(), immunizationRegistry.getId(), group.getName());
        if (old.isEmpty()) {
            return create(group, facility, immunizationRegistry);
        } else {
            EhrGroup ehrGroup = groupMapperR5.toEhrGroup(group, facility, immunizationRegistry);
            ehrGroup.setId(old.get().getId());
            ehrGroup.keepMembershipsOf(old.get());
            ehrGroupRepository.save(ehrGroup);
            return new MethodOutcome().setResource(groupMapperR5.toFhir(ehrGroup));
        }
    }

    /**
     * POST [facility]/Group: was annotated as a second update by mistake. The group
     * belongs to the pushing IIS, or to none for a user's own call (members are then
     * the facility's patients the body references).
     */
    @Create
    @Transactional
    public MethodOutcome create(@ResourceParam Group group, ServletRequestDetails requestDetails) {
        return create(group, requestSource.facility(requestDetails), requestSource.pushingRegistry(requestDetails).orElse(null));
    }

    public MethodOutcome create(@ResourceParam Group group, ServletRequestDetails requestDetails, ImmunizationRegistry immunizationRegistry) {
        Facility facility = requestSource.facility(requestDetails);
        return create(group, facility, immunizationRegistry);
    }

    public MethodOutcome create(@ResourceParam Group group, Facility facility, ImmunizationRegistry immunizationRegistry) {
        EhrGroup ehrGroup = groupMapperR5.toEhrGroup(group, facility, immunizationRegistry);
        ehrGroupRepository.save(ehrGroup);
        return new MethodOutcome().setResource(group);
    }

    public Group getRemoteGroup(IGenericClient client, EhrGroup ehrGroup) {
        EhrIdentifier ehrIdentifier = ehrGroup.getIdentifiers().stream().findAny().orElseThrow(
                () -> new RuntimeException("Group Identifier required for R5 testing")
        );
        Bundle bundle = client.search().forResource("Group")
                .where(Group.IDENTIFIER.exactly().identifier(ehrIdentifier.getValue())) //TODO type and system
//                .where(Group.MANAGING_ENTITY.hasId("Organization/"+facilityId)) // TODO set criteria
                .returnBundle(Bundle.class)
                .execute();
        for (Bundle.BundleEntryComponent entry : bundle.getEntry()) {
            if (entry.hasResource() && entry.getResource() instanceof Group
//                    && ((Group) entry.getResource()).getManagingEntity().getIdentifier().getValue().equals(String.valueOf(facilityId))
            ) {
                return (Group) entry.getResource();
            }
        }
        throw new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "Not remotely recorded");
    }

}
