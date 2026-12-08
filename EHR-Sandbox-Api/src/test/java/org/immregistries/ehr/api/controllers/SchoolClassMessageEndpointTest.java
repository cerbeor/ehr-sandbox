package org.immregistries.ehr.api.controllers;

import org.immregistries.ehr.api.ImmunizationRegistryService;
import org.immregistries.ehr.api.entities.AcknowledgmentObject;
import org.immregistries.ehr.api.entities.EhrGroup;
import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.entities.ImmunizationRegistry;
import org.immregistries.ehr.api.repositories.AcknowledgmentObjectRepository;
import org.immregistries.ehr.api.repositories.EhrGroupRepository;
import org.immregistries.ehr.api.repositories.EhrPatientRepository;
import org.immregistries.ehr.api.repositories.FeedbackRepository;
import org.immregistries.ehr.api.repositories.VaccinationEventRepository;
import org.immregistries.ehr.logic.SchoolMessagePrinter;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * …/patients/{patientId}/school-class-message?groupId=: one school class
 * message per student. GET prints it for the student's facility, POST sends
 * it over SOAP and stores the acknowledgment on the student.
 */
@ExtendWith(MockitoExtension.class)
class SchoolClassMessageEndpointTest {

    @Mock
    EhrGroupRepository ehrGroupRepository;
    @Mock
    EhrPatientRepository ehrPatientRepository;
    @Mock
    SchoolMessagePrinter schoolMessagePrinter;
    @Mock
    ImmunizationRegistryService immunizationRegistryService;
    @Mock
    FeedbackController feedbackController;
    @Mock
    AcknowledgmentObjectRepository acknowledgmentObjectRepository;
    @Mock
    FeedbackRepository feedbackRepository;
    @Mock
    VaccinationEventRepository vaccinationEventRepository;
    @InjectMocks
    Hl7v2Controller controller;

    @Test
    void printsTheStudentsMessageForTheirFacility() {
        Facility facility = new Facility();
        facility.setId(2);
        EhrPatient student = new EhrPatient();
        student.setFacility(facility);
        EhrGroup group = new EhrGroup();
        when(ehrGroupRepository.findByFacilityIdAndId(2, 5)).thenReturn(Optional.of(group));
        when(ehrPatientRepository.findById(8)).thenReturn(Optional.of(student));
        when(schoolMessagePrinter.buildStudentMessage(facility, group, student)).thenReturn("MSH|message");

        var response = controller.schoolClassMessage(2, 8, 5);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isEqualTo("MSH|message");
    }

    @Test
    void refusesAClassOfAnotherFacility() {
        when(ehrGroupRepository.findByFacilityIdAndId(2, 5)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> controller.schoolClassMessage(2, 8, 5))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("No group found");
        verifyNoInteractions(schoolMessagePrinter);
    }

    @Test
    void sendsNothingForAClassOfAnotherFacility() {
        when(ehrGroupRepository.findByFacilityIdAndId(2, 5)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> controller.schoolClassMessageSend(7, 2, 8, 5, "MSH|message"))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("No group found");
        verifyNoInteractions(immunizationRegistryService);
    }

    @Test
    void answersTheSoapErrorWhenTheRegistryCannotBeReached() {
        when(ehrGroupRepository.findByFacilityIdAndId(2, 5)).thenReturn(Optional.of(new EhrGroup()));
        ImmunizationRegistry registry = new ImmunizationRegistry();
        registry.setIisHl7Url("http://localhost:1/soap");
        when(immunizationRegistryService.getImmunizationRegistry(7)).thenReturn(registry);

        var response = controller.schoolClassMessageSend(7, 2, 8, 5, "MSH|message");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat((String) response.getBody()).startsWith("SOAP Error: ");
    }

    /** What the send does with the IIS's answer: stored on the student, tied to none of their vaccinations. */
    @Test
    void storesTheAcknowledgmentOnTheStudentWithoutVaccinations() {
        AcknowledgmentObject read = new AcknowledgmentObject();
        when(feedbackController.extractAckInfo(Optional.of(7), Optional.of(2), Optional.of(8), List.of(), "MSA|AA")).thenReturn(read);
        when(acknowledgmentObjectRepository.save(read)).thenReturn(read);

        AcknowledgmentObject ack = controller.processAck(7, Optional.of(2), Optional.of(8), List.of(), "MSH|message", "MSA|AA");

        assertThat(ack.getRawSource()).isEqualTo("MSH|message");
        verify(acknowledgmentObjectRepository).save(read);
        verifyNoInteractions(vaccinationEventRepository);
    }

    /** A VXU of a whole patient still ties its acknowledgment to all their vaccinations. */
    @Test
    void stillTiesAPatientsVxuAcknowledgmentToAllTheirVaccinations() {
        when(vaccinationEventRepository.findByPatientId(8)).thenReturn(List.of());
        AcknowledgmentObject read = new AcknowledgmentObject();
        when(feedbackController.extractAckInfo(any(), any(), any(), any(List.class), any())).thenReturn(read);
        when(acknowledgmentObjectRepository.save(read)).thenReturn(read);

        controller.processAck(7, Optional.of(2), Optional.of(8), Optional.empty(), "MSH|vxu", "MSA|AA");

        verify(vaccinationEventRepository).findByPatientId(8);
    }
}
