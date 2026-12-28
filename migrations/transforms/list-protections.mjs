// The locks a project already has, as one file the team can read and edit by rule ID.
import {createList} from '../../plugins/contexture/skills/contexture-maintain/scripts/protections.mjs';
const file='business_protections.yaml';

export default {
  changes:'contexture/business_protections.yaml is created and lists every protected business rule.',
  writes:[file],
  outdated:{guide:guide=>guide.exists(file)?[]:[file]},
  up:{guide:createList},
  down:{guide(guide){if(guide.exists(file))guide.remove(file)}}
};
