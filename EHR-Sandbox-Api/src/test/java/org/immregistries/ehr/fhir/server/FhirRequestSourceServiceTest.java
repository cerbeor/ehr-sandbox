package org.immregistries.ehr.fhir.server;

import ca.uhn.fhir.rest.server.exceptions.ResourceNotFoundException;
import ca.uhn.fhir.rest.server.servlet.ServletRequestDetails;
import org.hl7.fhir.r4.model.IdType;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.immregistries.ehr.api.repositories.FacilityRepository;
import org.immregistries.ehr.api.repositories.ImmunizationRegistryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.immregistries.ehr.api.AuditRevisionListener.IMMUNIZATION_REGISTRY_ID;
import static org.immregistries.ehr.api.AuditRevisionListener.USER_ID;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class FhirRequestSourceServiceTest {

    @Mock
    private ImmunizationRegistryRepository immunizationRegistryRepository;
    @Mock
    private FacilityRepository facilityRepository;
    @InjectMocks
    private FhirRequestSourceService service;

    private MockHttpServletRequest request;
    private ServletRequestDetails requestDetails;

    @BeforeEach
    void request() {
        request = new MockHttpServletRequest();
        requestDetails = mock(ServletRequestDetails.class);
    }

    private void servletRequest() {
        when(requestDetails.getServletRequest()).thenReturn(request);
    }

    @Test
    void aUsersOwnCallHasNoPushingRegistry() {
        servletRequest();

        assertThat(service.pushingRegistry(requestDetails)).isEmpty();
        verifyNoInteractions(immunizationRegistryRepository);
    }

    @Test
    void anIisPushResolvesTheUsersRegistry() {
        servletRequest();
        request.setAttribute(IMMUNIZATION_REGISTRY_ID, 7);
        request.setAttribute(USER_ID, 3);
        ImmunizationRegistry registry = new ImmunizationRegistry();
        when(immunizationRegistryRepository.findByIdAndUserId(7, 3)).thenReturn(Optional.of(registry));

        assertThat(service.pushingRegistry(requestDetails)).containsSame(registry);
    }

    @Test
    void aRegistryThatIsNotTheUsersIsAnUnknownSource() {
        servletRequest();
        request.setAttribute(IMMUNIZATION_REGISTRY_ID, 7);
        request.setAttribute(USER_ID, 4);
        when(immunizationRegistryRepository.findByIdAndUserId(7, 4)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.pushingRegistry(requestDetails))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> {
                    assertThat(e.getStatusCode()).isEqualTo(HttpStatus.NOT_ACCEPTABLE);
                    assertThat(e.getReason()).isEqualTo("unknown source");
                });
    }

    @Test
    void theFacilityIsTheFhirTenant() {
        Facility facility = new Facility();
        when(requestDetails.getTenantId()).thenReturn("12");
        when(facilityRepository.findById(12)).thenReturn(Optional.of(facility));

        assertThat(service.facility(requestDetails)).isSameAs(facility);
    }

    @Test
    void anUnknownFacilityIsRefused() {
        when(requestDetails.getTenantId()).thenReturn("12");
        when(facilityRepository.findById(12)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.facility(requestDetails))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.NOT_ACCEPTABLE));
    }

    @Test
    void localIdReadsTheUrlId() {
        assertThat(FhirRequestSourceService.localId(new IdType("Patient", "5"))).isEqualTo(5);
        assertThat(FhirRequestSourceService.localId(new IdType("http://ehr.example/fhir/R4/1/Patient/42/_history/3"))).isEqualTo(42);
        assertThat(FhirRequestSourceService.localId(new IdType("Patient", String.valueOf(Integer.MAX_VALUE)))).isEqualTo(Integer.MAX_VALUE);
    }

    @Test
    void anIdNoLocalResourceCanHaveIsNotFound() {
        assertThatThrownBy(() -> FhirRequestSourceService.localId(null)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> FhirRequestSourceService.localId(new IdType())).isInstanceOf(ResourceNotFoundException.class);
        for (String id : new String[]{"abc", "1.5", "-1", String.valueOf(Integer.MAX_VALUE + 1L)}) {
            assertThatThrownBy(() -> FhirRequestSourceService.localId(new IdType("Patient", id)))
                    .as(id).isInstanceOf(ResourceNotFoundException.class);
        }
    }
}
