#!/usr/bin/env node
/** Compare exact INTA customer build inputs across provider and recovery repositories. */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
const inputs = [
  'customer/', 'drizzle/', '.openai/hosting.json', 'package.json',
  'scripts/build-customer.mjs', 'scripts/customer-dev-server.mjs', 'data/tools.json',
  'assets/inta-brand/application-64.png', 'assets/inta-brand/application-192.png',
  'assets/inta-brand/application-512.png', 'assets/inta-brand/heritage-192.png',
  'portal/threat-catalog.js', 'portal/cyber-survivors.js', 'portal/card-game.js', 'portal/card-game.css',
];
function git(repo, args) {
  return execFileSync('git', ['-C', resolve(repo), ...args], {encoding:'utf8',maxBuffer:16*1024*1024});
}
function inventory(repo, revision) {
  const commit=git(repo,['rev-parse','--verify','--end-of-options',revision+'^{commit}']).trim();
  const entries=git(repo,['ls-tree','-rz','--full-tree',commit,'--',...inputs]).split('\0').filter(Boolean);
  return {commit,records:new Map(entries.map(entry=>{
    const tab=entry.indexOf('\t');return [entry.slice(tab+1),entry.slice(0,tab)];
  }))};
}
const args=process.argv.slice(2);
if(args.length!==4){
  process.stderr.write('Usage: node scripts/verify-customer-recovery.mjs <source-repo> <source-ref> <recovery-repo> <recovery-ref>\n');process.exitCode=2;
}else{
  try{
    const [source,recovery]=[inventory(...args.slice(0,2)),inventory(...args.slice(2))];
    const missing=[...source.records.keys()].filter(p=>!recovery.records.has(p));
    const changed=[...source.records.keys()].filter(p=>recovery.records.has(p)&&source.records.get(p)!==recovery.records.get(p));
    const unexpected=[...recovery.records.keys()].filter(p=>!source.records.has(p));
    const exact=!missing.length&&!changed.length&&!unexpected.length;
    console.log(JSON.stringify({source:source.commit,recovery:recovery.commit,exact,sourceInputs:source.records.size,recoveryInputs:recovery.records.size,missing,changed,unexpected},null,2));process.exitCode=Number(!exact);
  }catch(error){process.stderr.write('Cannot compare source inventories: '+error.message+'\n');process.exitCode=2;}
}
