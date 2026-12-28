// A decision is now a person's Git email and a typed phrase. This erases what approval
// passcodes left behind: the shared register, and the keys on private review receipts.
// Rule history stays exactly as written. It says who decided what and when, and a change
// to a protected rule's file, even to old metadata, would itself need a decision.
const file='approvers.json';
const receipts=value=>Object.values(value.protections??{}).filter(Array.isArray).flat().filter(row=>row&&typeof row==='object');
const marks=['key','signature'];

export default {
  changes:'Approval passcodes are gone. contexture/approvers.json is erased. Past decisions stay in each rule’s history.',
  writes:[file],
  outdated:{
    guide:guide=>guide.exists(file)?[file]:[],
    private:({value})=>receipts(value).some(row=>marks.some(mark=>mark in row))
  },
  up:{
    guide(guide){if(guide.exists(file))guide.remove(file)},
    private({value}){
      for(const row of receipts(value))for(const mark of marks)delete row[mark];
      return value;
    }
  },
  // Erased for good. After a downgrade a person sets up a passcode again and reviews again.
  down:{guide(){},private:({value})=>value}
};
