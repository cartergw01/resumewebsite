import fs from "node:fs";
import { compareFiles } from "./snapshots.mjs";
const [A,B]=process.argv.slice(2);
const norm=s=>s.replace(/__[A-Za-z_]+?_[0-9a-f]{6}/g,"__FONT").replace(/__variable_[0-9a-f]{6}/g,"__VAR");
const load=f=>JSON.parse(fs.readFileSync(f)).map(([id,s])=>[norm(id),norm(s)]).filter(([id])=>!/^(HTML|HEAD|META|LINK|SCRIPT|STYLE|TITLE|NOSCRIPT|BODY)\b/.test(id)||id.startsWith("BODY"));
let total=0,diffs=0,unmatched=0;const notes=[];
for(const k of compareFiles(A,B,".styles.json",notes)){let a=load(`${A}/${k}`),b=load(`${B}/${k}`);
  // Align on element identity; unmatched elements are reported.
  const report=(side,elements)=>{
    unmatched+=elements.length;
    if(elements.length)notes.push(`${k} only ${side}: ${elements.map(x=>x[0].slice(0,50)).join(", ")}`);
  };
  let i=0,j=0;while(i<a.length&&j<b.length){if(a[i][0]===b[j][0]){total++;if(a[i][1]!==b[j][1]){const pa=Object.fromEntries(a[i][1].split(";").filter(Boolean).map(x=>[x.slice(0,x.indexOf(":")),x.slice(x.indexOf(":")+1)]));const pb=Object.fromEntries(b[j][1].split(";").filter(Boolean).map(x=>[x.slice(0,x.indexOf(":")),x.slice(x.indexOf(":")+1)]));const props=Object.keys({...pa,...pb}).filter(p=>pa[p]!==pb[p]);if(props.length)diffs++;if(props.length&&notes.length<40)notes.push(`${k} ${a[i][0].slice(0,60)}: ${props.slice(0,5).map(p=>`${p}=${(pa[p]||"").slice(0,40)}→${(pb[p]||"").slice(0,40)}`).join(" ; ")}`)}i++;j++;}
    else{const ahead=b.slice(j,j+5).findIndex(x=>x[0]===a[i][0]);if(ahead>0){report("after",b.slice(j,j+ahead));j+=ahead}else{report("before",[a[i]]);i++}}}
  report("before",a.slice(i));
  report("after",b.slice(j));
}
console.log("elements compared:",total,"with any computed-style difference:",diffs,"unmatched:",unmatched);notes.forEach(n=>console.log("  ",n));
