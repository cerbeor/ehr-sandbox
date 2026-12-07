package org.immregistries.ehr.api;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class ProcessingFlavorTest {

    @ParameterizedTest
    @ValueSource(strings = {"SINGLENAME", "singlename", "SingleName Clinic", "Clinic_singlename", "A SINGLENAME B", "a_SingleName_b", "Clinic_R4_SINGLENAME"})
    void isActiveInAWholeWordInAnyCase(String name) {
        assertThat(ProcessingFlavor.SINGLENAME.isActiveIn(name)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"SINGLENAMES", "xsinglename", "A SINGLENAME_B", "A_SINGLENAME B", "", "   "})
    void isNotActiveInsideAWordNorBetweenMixedSeparators(String name) {
        assertThat(ProcessingFlavor.SINGLENAME.isActiveIn(name)).isFalse();
    }

    @Test
    void isNotActiveForANullName() {
        assertThat(ProcessingFlavor.SINGLENAME.isActiveIn(null)).isFalse();
    }

    @Test
    void readsTheKeyNotTheEnumName() {
        assertThat(ProcessingFlavor.PAIN_PERDU.isActiveIn("Clinic_painperdu")).isTrue();
        assertThat(ProcessingFlavor.PAIN_PERDU.isActiveIn("Clinic_PAIN_PERDU")).isFalse();
        assertThat(ProcessingFlavor.R4.isActiveIn("Clinic R45")).isFalse();
    }

    @Test
    void processingStyleListsEveryActiveFlavor() {
        assertThat(ProcessingFlavor.getProcessingStyle("north_clinic_r4_Uppercase"))
                .containsExactlyInAnyOrder(ProcessingFlavor.R4, ProcessingFlavor.UPPERCASE);
        assertThat(ProcessingFlavor.getProcessingStyle(null)).isEmpty();
    }
}
