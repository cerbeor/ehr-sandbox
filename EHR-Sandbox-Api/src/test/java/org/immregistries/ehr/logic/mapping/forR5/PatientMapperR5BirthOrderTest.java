package org.immregistries.ehr.logic.mapping.forR5;

import org.hl7.fhir.r5.model.BooleanType;
import org.hl7.fhir.r5.model.IntegerType;
import org.hl7.fhir.r5.model.Patient;
import org.immregistries.ehr.api.entities.EhrPatient;
import org.immregistries.ehr.logic.mapping.MappingHelperR5;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Answers;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.HashSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

/** Birth order (multipleBirthInteger) between the EHR patient and FHIR. */
@ExtendWith(MockitoExtension.class)
class PatientMapperR5BirthOrderTest {

    @Mock(answer = Answers.RETURNS_DEEP_STUBS)
    private MappingHelperR5 mappingHelperR5;
    @InjectMocks
    private PatientMapperR5 mapper;

    /** A new EhrPatient has no name set (null), which the mapper iterates. */
    private static EhrPatient withNames(EhrPatient patient) {
        patient.setNames(new HashSet<>());
        return patient;
    }

    private static EhrPatient withBirthOrder(String birthOrder) {
        EhrPatient patient = withNames(new EhrPatient());
        patient.setBirthOrder(birthOrder);
        return patient;
    }

    @Test
    void readsTheNumberNotHapisToString() {
        Patient fhir = new Patient();
        fhir.setMultipleBirth(new IntegerType(3));

        assertThat(mapper.toEhrPatient(fhir).getBirthOrder()).isEqualTo("3");
    }

    @Test
    void roundTrips() {
        Patient fhir = new Patient();
        fhir.setMultipleBirth(new IntegerType(2));

        Patient back = mapper.toFhir(withNames(mapper.toEhrPatient(fhir)));

        assertThat(back.getMultipleBirthIntegerType().getValue()).isEqualTo(2);
    }

    @Test
    void writesWhatOlderImportsStored() {
        Patient fhir = mapper.toFhir(withBirthOrder("IntegerType[3]"));

        assertThat(fhir.getMultipleBirthIntegerType().getValue()).isEqualTo(3);
    }

    @Test
    void leavesOutABirthOrderThatIsNotANumberInsteadOfFailing() {
        EhrPatient patient = withBirthOrder("first");

        assertThatCode(() -> mapper.toFhir(patient)).doesNotThrowAnyException();
        assertThat(mapper.toFhir(patient).hasMultipleBirth()).isFalse();
    }

    @Test
    void fallsBackToTheMultipleBirthFlag() {
        EhrPatient patient = withBirthOrder("first");
        patient.setBirthFlag("Y");

        assertThat(mapper.toFhir(patient).getMultipleBirth()).isInstanceOf(BooleanType.class);
    }

    @Test
    void toleratesNoBirthFlag() {
        EhrPatient patient = withBirthOrder(null);
        patient.setBirthFlag(null);

        assertThatCode(() -> mapper.toFhir(patient)).doesNotThrowAnyException();
    }
}
