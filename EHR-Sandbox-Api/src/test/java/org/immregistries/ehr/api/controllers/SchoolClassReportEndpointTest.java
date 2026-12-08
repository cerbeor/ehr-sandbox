package org.immregistries.ehr.api.controllers;

import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.repositories.EhrGroupRepository;
import org.immregistries.ehr.logic.SchoolMessagePrinter;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** GET …/groups/{groupId}/school-class-report: the group's report, printed for its own facility. */
@ExtendWith(MockitoExtension.class)
class SchoolClassReportEndpointTest {

    @Mock
    EhrGroupRepository ehrGroupRepository;
    @Mock
    SchoolMessagePrinter schoolMessagePrinter;
    @InjectMocks
    Hl7v2Controller controller;

    @Test
    void printsTheGroupsReportForItsFacility() {
        Facility facility = new Facility();
        facility.setId(2);
        EhrGroup group = new EhrGroup();
        group.setFacility(facility);
        when(ehrGroupRepository.findByFacilityIdAndId(2, 5)).thenReturn(Optional.of(group));
        when(schoolMessagePrinter.buildSchoolClassReport(facility, group)).thenReturn("MSH|report");

        var response = controller.schoolClassReport(2, 5);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isEqualTo("MSH|report");
    }

    @Test
    void refusesAGroupOfAnotherFacility() {
        when(ehrGroupRepository.findByFacilityIdAndId(2, 5)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> controller.schoolClassReport(2, 5))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("No group found");
        verifyNoInteractions(schoolMessagePrinter);
    }
}
