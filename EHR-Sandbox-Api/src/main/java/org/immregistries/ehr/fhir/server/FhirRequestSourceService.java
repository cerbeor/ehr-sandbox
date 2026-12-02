package org.immregistries.ehr.fhir.server;

import ca.uhn.fhir.rest.api.server.RequestDetails;
import ca.uhn.fhir.rest.server.exceptions.ResourceNotFoundException;
import ca.uhn.fhir.rest.server.servlet.ServletRequestDetails;
import jakarta.servlet.http.HttpServletRequest;
import org.hl7.fhir.instance.model.api.IIdType;
import org.immregistries.ehr.api.entities.EhrUtils;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.immregistries.ehr.api.repositories.FacilityRepository;
import org.immregistries.ehr.api.repositories.ImmunizationRegistryRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;

import static org.immregistries.ehr.api.AuditRevisionListener.IMMUNIZATION_REGISTRY_ID;
import static org.immregistries.ehr.api.AuditRevisionListener.USER_ID;

/**
 * Where a write to the EHR's FHIR server comes from, and which facility it targets.
 * <p>
 * Two kinds of caller write here:
 * <ul>
 *     <li>an IIS pushing resources through a subscription notification: the bundle
 *     provider identifies its registry and sets {@code IMMUNIZATION_REGISTRY_ID} (and
 *     {@code USER_ID}) on the request. Resources are matched by identifiers or by that
 *     registry's external ids, as an import does;</li>
 *     <li>a user's own call (Bearer or Basic auth): no registry. Resources are the EHR's
 *     own, named by local ids.</li>
 * </ul>
 */
@Service
public class FhirRequestSourceService {

    @Autowired
    private ImmunizationRegistryRepository immunizationRegistryRepository;
    @Autowired
    private FacilityRepository facilityRepository;

    /**
     * The IIS pushing this request, or empty for a user's own call.
     *
     * @throws ResponseStatusException 406 "unknown source" when a registry is set but is not the user's
     */
    public Optional<ImmunizationRegistry> pushingRegistry(ServletRequestDetails requestDetails) {
        HttpServletRequest request = requestDetails.getServletRequest();
        Integer registryId = (Integer) request.getAttribute(IMMUNIZATION_REGISTRY_ID);
        if (registryId == null) {
            return Optional.empty();
        }
        return Optional.of(immunizationRegistryRepository.findByIdAndUserId(registryId, (Integer) request.getAttribute(USER_ID))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "unknown source")));
    }

    /**
     * The facility named by the FHIR tenant id (the interceptor already restricted it to the user's facilities).
     */
    public Facility facility(RequestDetails requestDetails) {
        return facilityRepository.findById(EhrUtils.convert(requestDetails.getTenantId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_ACCEPTABLE, "Invalid facility id"));
    }

    /**
     * The local id a URL names, e.g. 5 for {@code Patient/5}.
     *
     * @throws ResourceNotFoundException 404 when it is missing or not a number, as no local resource can have it
     */
    public static Integer localId(IIdType theId) {
        if (theId == null || !theId.hasIdPart()) {
            throw new ResourceNotFoundException("Missing resource id");
        }
        if (!theId.isIdPartValidLong() || theId.getIdPartAsLong() > Integer.MAX_VALUE || theId.getIdPartAsLong() < 0) {
            throw new ResourceNotFoundException(theId);
        }
        return theId.getIdPartAsLong().intValue();
    }
}
