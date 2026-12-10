package org.immregistries.ehr.api.controllers;

import org.immregistries.ehr.api.repositories.AcknowledgmentObjectRepository;
import org.immregistries.ehr.api.repositories.FeedbackRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.inOrder;

/** DELETE …/patients/{id}/acks clears the patient's acknowledgments and feedback. */
@ExtendWith(MockitoExtension.class)
class PatientAcksDeleteEndpointTest {

    @Mock
    FeedbackRepository feedbackRepository;
    @Mock
    AcknowledgmentObjectRepository acknowledgmentObjectRepository;
    @InjectMocks
    FeedbackController controller;

    @Test
    void deletesTheAcksFeedbackThenThePatientsFeedbackThenTheAcks() {
        assertThat(controller.deletePatientAcks(8).getStatusCode()).isEqualTo(HttpStatus.OK);

        // The acks go last: any feedback still pointing at one would refuse its delete.
        InOrder order = inOrder(feedbackRepository, acknowledgmentObjectRepository);
        order.verify(feedbackRepository).deleteByAcknowledgmentObjectPatientId(8);
        order.verify(feedbackRepository).deleteByPatientId(8);
        order.verify(acknowledgmentObjectRepository).deleteByPatientId(8);
        order.verifyNoMoreInteractions();
    }
}
