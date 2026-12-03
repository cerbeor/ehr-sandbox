package org.immregistries.ehr.logic.mapping;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class MappingHelperTest {

    @Test
    void birthOrderReadsNumbers() {
        assertThat(MappingHelper.birthOrderNumber("3")).isEqualTo(3);
        assertThat(MappingHelper.birthOrderNumber(" 2 ")).isEqualTo(2);
    }

    @Test
    void birthOrderReadsWhatOlderImportsStored() {
        assertThat(MappingHelper.birthOrderNumber("IntegerType[3]")).isEqualTo(3);
    }

    @Test
    void birthOrderThatIsNotANumberGivesNull() {
        assertThat(MappingHelper.birthOrderNumber(null)).isNull();
        assertThat(MappingHelper.birthOrderNumber("")).isNull();
        assertThat(MappingHelper.birthOrderNumber("Y")).isNull();
        assertThat(MappingHelper.birthOrderNumber("IntegerType[x]")).isNull();
    }
}
