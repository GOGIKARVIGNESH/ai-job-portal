import type {ProfileWrite} from '@job-portal/contracts';
/** Information present, never a qualification or eligibility assessment. */
export function profileAreas(profile:Pick<ProfileWrite,'summary'|'targetRole'|'locationCity'|'locationCountry'|'skillIds'|'education'|'experience'|'projects'|'remotePreference'|'preferredJobTypes'|'preferredRoleCategories'>){
 return [
  {label:'Summary',complete:!!profile.summary.trim()},
  {label:'Target role',complete:!!profile.targetRole},
  {label:'Location',complete:!!(profile.locationCity||profile.locationCountry)},
  {label:'Skills',complete:profile.skillIds.length>0},
  {label:'Education',complete:profile.education.length>0},
  {label:'Experience',complete:profile.experience.length>0},
  {label:'Projects',complete:profile.projects.length>0},
  {label:'Preferences',complete:!!(profile.remotePreference||profile.preferredJobTypes.length||profile.preferredRoleCategories.length)},
 ];
}
