"""Discover literal schedules in a checkout without loading or executing application code."""
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

SKIP={'.git','.local','.contexture','.venv','node_modules','vendor','dist','target','bin','obj','.terraform','__pycache__'}
CRON=re.compile(r'^(?:[\w*/,?#LW-]+\s+){4}[\w*/,?#LW-]+(?:\s+[\w*/,?#LW-]+)?$',re.I)
ENTRY=re.compile(r'^(?P<schedule>@(?:reboot|yearly|annually|monthly|weekly|daily|midnight|hourly)|(?:\S+\s+){4}\S+)\s+(?P<command>.+)$')
CALL=re.compile(r'''(?:\bcron\.(?:schedule|scheduleJob)\s*\(|@(?:Cron|Scheduled)\s*\(\s*(?:cron\s*=\s*)?|\.timer\s*\([^\n]*?schedule\s*:\s*)\s*["']([^"']+)["']''')


def paths_in(root):
    run=subprocess.run(['git','-C',str(root),'ls-files','-z','--cached','--others','--exclude-standard','--','.'],capture_output=True)
    if run.returncode==0:
        names = (os.fsdecode(p) for p in run.stdout.split(b'\0') if p)
        return sorted({name for name in names if '.local' not in Path(name).parts})
    paths=[]
    for directory,dirs,files in os.walk(root):
        dirs[:]=[d for d in dirs if d not in SKIP and not d.startswith('.venv')]
        for name in files:
            paths.append(str((Path(directory)/name).relative_to(root)))
    return sorted(paths)


def discover(root,records):
    found=[]
    seen={}
    for rel in paths_in(root):
        path=root/rel
        cronfile=path.name.lower() in ('crontab','cronfile') or path.suffix=='.cron' or 'cron.d' in path.parts
        workflow=rel.startswith('.github/workflows/')
        if not (cronfile or path.suffix.lower() in ('.yaml','.yml','.timer','.ts','.js','.mjs','.cjs','.java','.kt','.cs','.py','.json')):
            continue
        if any(p in SKIP for p in Path(rel).parts) or path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(root) or path.stat().st_size>1_000_000:
            continue
        raw=path.read_bytes()
        try: lines=raw.decode().splitlines()
        except UnicodeError: continue
        timezone='Unknown'
        kube=False
        resource_name=path.name
        for i,line in enumerate(lines):
            text=line.strip()
            if not text or text.startswith(('#','//','* ')) and not cronfile: continue
            if text.startswith('#'): continue
            if text=='---': kube=False;timezone='Unknown';resource_name=path.name
            if re.fullmatch(r'kind:\s*CronJob(?:\s*#.*)?',text): kube=True
            if cronfile and text.startswith('CRON_TZ='):
                timezone=text.partition('=')[2].strip('"\'');continue
            if kube and text.startswith('name:') and resource_name==path.name:
                resource_name=text.partition(':')[2].strip().strip('\"\'')
            schedule=None
            command=''
            user=''
            identity=resource_name
            if cronfile:
                match=ENTRY.match(text)
                if match and (match['schedule'].startswith('@') or CRON.fullmatch(match['schedule'])):
                    schedule=match['schedule'];command=match['command'];identity=command
            elif workflow and (match:=re.match(r'''-?\s*cron:\s*["']?([^"'#]+)''',text)):
                schedule=match[1].strip();timezone='UTC (workflow default)'
            elif kube and text.startswith('schedule:'):
                schedule=text.partition(':')[2].split('#',1)[0].strip().strip('\'"')
                block='\n'.join(lines[i:]).split('\n---',1)[0]
                preceding='\n'.join(lines[:i]).rsplit('\n---',1)[-1]
                zone=re.search(r'^\s*timeZone:\s*([^#\n]+)',preceding+'\n'+block,re.M)
                timezone=zone[1].strip().strip('\'"') if zone else 'Controller timezone'
            elif path.suffix=='.timer' and text.startswith('OnCalendar='):
                schedule=text.partition('=')[2].strip()
            elif match:=CALL.search(text):
                schedule=match[1];identity=text.replace(match[1],'<cadence>',1)
            if not schedule: continue
            if command and ('cron.d' in Path(rel).parts or rel.endswith('etc/crontab')):
                user,sep,command=command.partition(' ')
                if not sep or not command.strip():continue
            digest=hashlib.sha256((rel+'\0'+identity).encode()).hexdigest()[:14]
            seen[digest]=seen.get(digest,0)+1
            key='schedule-'+digest+('' if seen[digest]==1 else '-'+str(seen[digest]))
            evidence=dict(kind='schedule',path=rel,start=i+1,line=i+1,end=i+1,code=line,digest=hashlib.sha256(raw).hexdigest())
            matches=[r for r in records if r['kind']=='job' and r['source']==rel and r['fields'].get('Schedule')==schedule and r['row']==i+1]
            if matches:continue
            title=f'{path.name} schedule · {schedule}'
            summary=f'The checkout declares a scheduled trigger in {rel} at line {i+1}.'
            fields={'Handbook title':title,'Handbook summary':summary,'Schedule':schedule,'Timezone':timezone,'Trigger':'Scheduled','Verification status':'Declared in checkout. Run evidence unknown.','Source excerpts':json.dumps([evidence])}
            if command:fields['Command']=command
            if user:fields['Run as']=user
            found.append(dict(id='job:'+key,kind='job',key=key,title=title,summary=summary,fields=fields,source=rel,row=i+1,links=[],editable=['Handbook title','Handbook summary'],title_field='Handbook title',summary_field='Handbook summary'))
    return found
