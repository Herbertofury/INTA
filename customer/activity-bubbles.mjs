// Private per-tab confirmations, separate from the anonymous shared feed.
const events=Object.freeze({
  'account-created':{title:'My space is ready',message:'Your private INTA profile was created.',art:'account',tone:'welcome',action:'account'},
  'request-saved':{title:'Request saved',message:'Saved in My space. No appointment has been confirmed.',art:'request',tone:'record',action:'account'},
  'feedback-saved':{title:'Feedback saved',message:'Saved privately. Email INTA if you want the team to receive it.',art:'request',tone:'record',action:'account'},
  'feedback-draft':{title:'Feedback draft ready',message:'Send it from your email app to share it with INTA.',art:'request',tone:'record',action:'email'},
  'fix-reported':{title:'You marked this fixed',message:'Your troubleshooting result was recorded in this guide.',art:'repair',tone:'success',action:'guide'},
});
export function describeActivity(kind){
  return typeof kind==='string'&&Object.hasOwn(events,kind)?{kind,...events[kind]}:null;
}

/** Private, per-tab confirmations remain separate from the public feed. */
export function createActivityHistory(){
  const entries=[];
  return Object.freeze({
    show(kind){const entry=describeActivity(kind);if(!entry)return false;entries.unshift(entry);if(entries.length>12)entries.pop();return true;},
    list(){return entries.map(entry=>({...entry}));},
    clear(){entries.length=0;},
  });
}
