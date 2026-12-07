import {createFeatureSelector, createSelector} from '@ngrx/store';
import {isSchoolClass} from '../../models/school-class';
import {getError, isLoading} from '../call-state';
import {adapter, groupFeatureKey, GroupState} from './group.reducer';

export const selectGroupState = createFeatureSelector<GroupState>(groupFeatureKey);

const {selectAll, selectEntities} = adapter.getSelectors();

export const selectAllGroups = createSelector(selectGroupState, selectAll);
export const selectGroupEntities = createSelector(selectGroupState, selectEntities);
export const selectGroupsLoading = createSelector(selectGroupState, (s) => isLoading(s.callState));
export const selectGroupsError = createSelector(selectGroupState, (s) => getError(s.callState));

/** The facility's groups other than school classes: what the Groups pages and pickers offer. */
export const selectPlainGroups = createSelector(selectAllGroups, (groups) => groups.filter((group) => !isSchoolClass(group)));
/** The facility's school classes (groups with the reserved code). */
export const selectSchoolClasses = createSelector(selectAllGroups, (groups) => groups.filter(isSchoolClass));
