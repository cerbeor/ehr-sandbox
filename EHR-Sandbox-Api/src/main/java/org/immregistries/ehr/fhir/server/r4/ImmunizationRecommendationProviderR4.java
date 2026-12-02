package org.immregistries.ehr.fhir.server.r4;

import ca.uhn.fhir.rest.server.exceptions.UnprocessableEntityException;
import org.immregistries.ehr.fhir.server.FhirRequestSourceService;
import ca.uhn.fhir.rest.annotation.ResourceParam;
import ca.uhn.fhir.rest.annotation.Update;
import ca.uhn.fhir.rest.api.MethodOutcome;
import ca.uhn.fhir.rest.server.IResourceProvider;
import ca.uhn.fhir.rest.server.servlet.ServletRequestDetails;
import org.hl7.fhir.r4.model.IdType;
import org.hl7.fhir.r4.model.ImmunizationRecommendation;
import org.hl7.fhir.r4.model.Reference;
import org.hl7.fhir.r4.model.ResourceType;
import org.immregistries.ehr.api.entities.EhrUtils;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.immregistries.ehr.api.repositories.FacilityRepository;
import org.immregistries.ehr.logic.RecommendationService;
import org.immregistries.ehr.logic.ResourceIdentificationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Controller;
import org.springframework.web.server.ResponseStatusException;


@Controller
public class ImmunizationRecommendationProviderR4 implements IResourceProvider, EhrFhirProviderR4<ImmunizationRecommendation> {
    private static final Logger logger = LoggerFactory.getLogger(ImmunizationRecommendationProviderR4.class);
    @Autowired
    private FhirRequestSourceService requestSource;

    @Override
    public Class<ImmunizationRecommendation> getResourceType() {
        return ImmunizationRecommendation.class;
    }

    public ResourceType getResourceName() {
        return ResourceType.ImmunizationRecommendation;
    }

    @Autowired
    private RecommendationService recommendationService;

    @Autowired
    private ResourceIdentificationService resourceIdentificationService;
    @Autowired
    private FacilityRepository facilityRepository;

    /**
     * PUT [facility]/ImmunizationRecommendation (see {@link FhirRequestSourceService}).
     * The EHR keeps one recommendation per patient and per IIS that sent it, so only an
     * IIS push is accepted: a user's own call answers 422.
     */
    @Update
    public MethodOutcome update(@ResourceParam ImmunizationRecommendation immunizationRecommendation, ServletRequestDetails requestDetails) {
        ImmunizationRegistry immunizationRegistry = requestSource.pushingRegistry(requestDetails)
                .orElseThrow(() -> new UnprocessableEntityException(
                        "ImmunizationRecommendation is only accepted from an IIS, through a subscription notification: the EHR keeps one per IIS"));
        return update(immunizationRecommendation, requestDetails, immunizationRegistry);
    }

    public MethodOutcome update(@ResourceParam ImmunizationRecommendation immunizationRecommendation, ServletRequestDetails requestDetails, ImmunizationRegistry immunizationRegistry) {
        Facility facility = requestSource.facility(requestDetails);
        Integer patientLocalId = resourceIdentificationService.getLocalPatientId(immunizationRecommendation.getPatient(), immunizationRegistry, facility);
        immunizationRecommendation.setPatient(new Reference(EhrUtils.convert(patientLocalId)));
        return new MethodOutcome().setResource(recommendationService.saveInStore(immunizationRecommendation, facility.getId(), patientLocalId, immunizationRegistry));
    }


    public MethodOutcome deleteConditional(IdType theId, String theConditionalUrl, ServletRequestDetails requestDetails, ImmunizationRegistry immunizationRegistry) {
//        Facility facility = facilityRepository.findById(Integer.parseInt(requestDetails.getTenantId()))
//                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "Invalid facility id"));
//
////        String dbPatientID = resourceIdentificationService.getPatientLocalId(immunizationRecommendation.getPatient(), immunizationRegistry, facility);
////        immunizationRecommendation.setPatient(new Reference(dbPatientID));
//        Predicate<ImmunizationRecommendation> predicate;
//        if (theId != null && !StringUtils.isBlank(theId.getIdPart())) {
//            predicate = immunizationRecommendation -> immunizationRecommendation.getId().equals(theId.getIdPart());
//        } else  {
//            UrlType urlType = new UrlType(theConditionalUrl);
//            String[] paramIdentifier = Stream.of(urlType.getValue().split("\\?")[1].split("&"))
//                    .map(kv -> kv.split("="))
//                    .filter(kv -> "identifier".equalsIgnoreCase(kv[0]))
//                    .map(kv -> kv[1])
//                    .findFirst()
//                    .orElse("|").split("\\|",2);
//            Predicate<Identifier> identifierPredicate;
//            if (paramIdentifier.length > 1) {
//                identifierPredicate = identifier -> identifier.getSystem().equals(paramIdentifier[0]) && identifier.getValue().equals(paramIdentifier[1]);
//            } else {
//                identifierPredicate = identifier ->  identifier.getValue().equals(paramIdentifier[0]);
//            }
//            predicate = immunizationRecommendation -> immunizationRecommendation.getIdentifier().stream().anyMatch(identifierPredicate);
//        }
//        immunizationRecommendationsStore.getOrDefault(facility.getId(), new HashMap<>(0))
//                .getOrDefault(pa)
//                .removeIf(predicate);
//        immunizationRecommendationsStore.get(facility.getId()).get(theId)
        return new MethodOutcome();
    }
}
