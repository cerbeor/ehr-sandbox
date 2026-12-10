package org.immregistries.ehr.api.controllers;

import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.repositories.EhrGroupRepository;
import org.immregistries.ehr.api.repositories.EhrSubscriptionRepository;
import org.immregistries.ehr.api.repositories.ImmunizationRegistryRepository;
import org.immregistries.ehr.api.security.UserDetailsServiceImpl;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.*;

/** DELETE /registry/{id} removes an unused IIS connection and refuses one still in use. */
@ExtendWith(MockitoExtension.class)
class RegistryDeleteEndpointTest {

    @Mock
    ImmunizationRegistryRepository immunizationRegistryRepository;
    @Mock
    EhrGroupRepository ehrGroupRepository;
    @Mock
    EhrSubscriptionRepository ehrSubscriptionRepository;
    @Mock
    UserDetailsServiceImpl userDetailsService;
    @InjectMocks
    ImmunizationRegistryController controller;

    private static EhrGroup group(String name) {
        EhrGroup group = new EhrGroup();
        group.setName(name);
        return group;
    }

    @Test
    void deletesAnUnusedConnectionOfTheCurrentUser() {
        when(ehrGroupRepository.findByImmunizationRegistryId(3)).thenReturn(List.of());
        when(userDetailsService.currentUserId()).thenReturn(7);

        assertThat(controller.removeImmunizationRegistry(3).getStatusCode()).isEqualTo(HttpStatus.OK);

        verify(immunizationRegistryRepository).deleteByIdAndUserId(3, 7);
    }

    @Test
    void refusesAConnectionGroupsAndSubscriptionsStillUse() {
        when(ehrGroupRepository.findByImmunizationRegistryId(3)).thenReturn(List.of(group("Cohort"), group("Class 4B")));
        when(ehrSubscriptionRepository.countByImmunizationRegistryId(3)).thenReturn(1L);

        ResponseEntity<String> answer = controller.removeImmunizationRegistry(3);

        assertThat(answer.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(answer.getBody()).isEqualTo("This IIS connection is still used by group Cohort, group Class 4B, 1 subscription");
        verify(immunizationRegistryRepository, never()).deleteByIdAndUserId(anyInt(), anyInt());
    }

    @Test
    void countsSeveralSubscriptions() {
        when(ehrGroupRepository.findByImmunizationRegistryId(3)).thenReturn(List.of());
        when(ehrSubscriptionRepository.countByImmunizationRegistryId(3)).thenReturn(2L);

        assertThat(controller.removeImmunizationRegistry(3).getBody())
                .isEqualTo("This IIS connection is still used by 2 subscriptions");
        verify(immunizationRegistryRepository, never()).deleteByIdAndUserId(anyInt(), anyInt());
    }
}
