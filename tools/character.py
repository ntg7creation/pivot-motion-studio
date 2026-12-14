"""Build a clothed athlete from MakeHuman's CC0 hm08 mesh, default rig, weights and targets.
Offline preparation only. Run from the project root with numpy and Pillow installed.
"""
from pathlib import Path
import json, struct, io
import numpy as np
from PIL import Image
from collections import defaultdict

SOURCE = Path("source")
OUT = Path("public/character")
OUT.mkdir(exist_ok=True, parents=True)

def obj(name):
    vertices, uv, groups = [], [], defaultdict(list)
    group = "body"
    for line in (SOURCE / (name + ".obj")).read_text(encoding="utf8",errors="replace").splitlines():
        row = line.split()
        if not row: continue
        if row[0]=="g": group=row[1]
        if row[0]=="v": vertices.append([float(x) for x in row[1:4]])
        if row[0]=="vt": uv.append([float(row[1]),1-float(row[2])])
        if row[0]=="f":
            groups[group].append(tuple(tuple(int(x)-1 for x in v.split("/")[:2]) for v in row[1:]))
    return np.array(vertices),np.array(uv),groups

verts,uv,groups = obj("base")
for name,factor in {
    "african-male-young":.76, "asian-male-young":.12, "caucasian-male-young":.12,
    "universal-male-young-maxmuscle-averageweight":.75,
    "universal-male-young-maxmuscle-maxweight":.17,
    "male-young-maxmuscle-averageweight-idealproportions":.29,
}.items():
    delta=np.loadtxt(SOURCE/(name+".target"))
    verts[delta[:,0].astype(int)]+=delta[:,1:]*factor

body_ids = sorted({v for f in groups['body'] for v,_ in f})
floor=verts[body_ids,1].min()
scale=1.82/(verts[body_ids,1].max()-floor)
def meters(v):
    return (v-[0,floor,0])*scale
v=meters(verts)
rig=json.loads((SOURCE/'default.mhskel').read_text())
weights=json.loads((SOURCE/'default_weights.mhw').read_text())['weights']
def point(key,end='head'):
    return v[rig['joints'][rig['bones'][key][end]]].mean(axis=0)

# Collapse facial and foot detail onto a compact, world-aligned A-pose skeleton.
# The rest frames have identity rotation. Rotations therefore transfer directly
# between BVH, glTF and JSON on this rig, without hidden pre-rotations.
names,parents,rest,aliases=[],[],[],{}
def bone(name,parent,source,*extra,center=None):
    names.append(name)
    parents.append(-1 if parent is None else names.index(parent))
    rest.append(point(source) if center is None else center)
    for key in (source,*extra): aliases[key]=len(rest)-1

bone("Hips",None,"root","pelvis.L","pelvis.R","spine05",center=(point('upperleg01.L')+point('upperleg01.R'))/2)
bone('Spine','Hips','spine04')
bone('Spine1','Spine','spine03')
bone('Spine2','Spine1','spine02','breast.L','breast.R')
bone('Chest','Spine2','spine01')
bone('Neck','Chest','neck01','neck02','neck03')
bone('Head','Neck','head')
for side,s in [('Left','.L'),('Right','.R')]:
    bone(side+'Shoulder','Chest','clavicle'+s,'shoulder01'+s)
    bone(side+'Arm',side+'Shoulder','upperarm01'+s,'upperarm02'+s)
    bone(side+'ForeArm',side+'Arm','lowerarm01'+s)
    bone(side+'ForeArmTwist',side+'ForeArm','lowerarm02'+s)
    bone(side+'Hand',side+'ForeArmTwist','wrist'+s,*['metacarpal%d'%i+s for i in range(1,5)])
    for i,digit in enumerate(['Thumb','Index','Middle','Ring','Pinky'],1):
        parent=side+'Hand'
        for j in range(1,4):
            name=side+'Hand'+digit+str(j)
            bone(name,parent,'finger%d-%d'%(i,j)+s)
            parent=name
    bone(side+'UpLeg','Hips','upperleg01'+s,'upperleg02'+s)
    bone(side+'Leg',side+'UpLeg','lowerleg01'+s,'lowerleg02'+s)
    bone(side+'Foot',side+'Leg','foot'+s)
    bone(side+'ToeBase',side+'Foot','toe2-1'+s,*[key for key in weights if key.startswith('toe') and key.endswith(s)],
        center=point('foot'+s)+np.array([0,-.045,.135]))
# Extra children of Head use the source orbital pivot. The two lid
# hinges and eyeball share this centre but have independent channels.
for side,s in [('Left','.L'),('Right','.R')]:
    bone(side+'Eye','Head','eye'+s)
    bone(side+'UpperLid','Head','orbicularis03'+s)
    bone(side+'LowerLid','Head','orbicularis04'+s)
rest=np.array(rest)
skin=np.zeros((len(v),len(names)))
for key,entries in weights.items():
    if not entries: continue
    # The visible high-poly eyes are separate. Leave the inner sockets
    # fixed to the face, except for their original eyelid weights.
    col=names.index('Head') if key.startswith('eye.') else aliases.get(key,names.index('Head'))
    ids,w=np.asarray(entries).T
    skin[ids.astype(int),col]+=w

for side,s in [('Left',1),('Right',-1)]:
    # A common MTP hinge across the forefoot with a soft crease under the ball.
    foot=names.index(side+'Foot')
    toes=names.index(side+'ToeBase')
    idx=(v[:,1]<.095)&(v[:,0]*s>0)
    r=np.clip((v[idx,2]-point('foot.'+side[0])[2]-.108)/.049,0,1)
    skin[idx,:]=0
    skin[idx,toes]=r*r*(3-2*r)
    skin[idx,foot]=1-skin[idx,toes]

def compact(weights):
    joints=np.argsort(-weights,axis=1)[:,:4]
    w=np.take_along_axis(weights,joints,axis=1)
    assert np.min(w.sum(axis=1))>0
    joints[w==0]=0
    return joints,w/w.sum(axis=1)[:,None]

def glb(g,buf):
    g['buffers']=[dict(byteLength=len(buf))]
    head=json.dumps(g,separators=(',',':')).encode()
    head+=b' '*(-len(head)%4)
    return struct.pack('<4sIII4s',b'glTF',2,28+len(buf)+len(head),len(head),b'JSON')+head+struct.pack('<I4s',len(buf),b'BIN\0')+buf

class Model:
    def __init__(self):
        self.bin=bytearray()
        self.meshes=[]
        self.g=dict(asset=dict(version='2.0',generator='Pivot / MakeHuman hm08 CC0',copyright="MakeHuman CC0 and original sportswear"),
            scene=0,scenes=[dict(nodes=[0])],nodes=[],accessors=[],bufferViews=[],meshes=self.meshes,
            images=[],textures=[],materials=[],skins=[])
    def view(self,data,target=None):
        views=self.g['bufferViews']
        views.append(dict(buffer=0,byteOffset=len(self.bin),byteLength=len(data)))
        if target: views[-1]['target']=target
        self.bin.extend(data)
        self.bin.extend(bytes(-len(self.bin)%4))
        return len(views)-1
    def attr(self,values,kind,typ=5126,target=34962,bounds=False):
        values=np.asarray(values,dtype={5126:'<f4',5123:'<u2',5121:'u1',5125:'<u4'}[typ])
        a=dict(bufferView=self.view(values.tobytes(),target),componentType=typ,type=kind,count=len(values))
        if bounds: a.update(min=values.min(axis=0).tolist(),max=values.max(axis=0).tolist())
        self.g['accessors'].append(a)
        return len(self.g['accessors'])-1
    def material(self,name,tex=None,color=(1,1,1),rough=.75,alpha=None,size=2048,tiling=False):
        pbr=dict(baseColorFactor=[*color,1],roughnessFactor=rough,metallicFactor=0)
        mat=dict(name=name,pbrMetallicRoughness=pbr,doubleSided=alpha is not None or tiling)
        if alpha is not None: mat.update(alphaMode="MASK",alphaCutoff=alpha)
        if name=='Trunks':
            # The woven fabric is matte, including grazing-angle folds.
            self.g['extensionsUsed']=['KHR_materials_specular']
            mat['extensions']={'KHR_materials_specular':{'specularFactor':0.0}}
        if tex:
            # glTF-compatible texture encoding
            im=Image.open(SOURCE/tex).convert('RGBA' if alpha is not None else 'RGB')
            im.thumbnail((size,size),Image.Resampling.LANCZOS)
            data=io.BytesIO()
            if alpha is not None: im.save(data,format='PNG')
            else: im.save(data,format='JPEG',quality=93)
            pbr['baseColorTexture']=dict(index=len(self.g['textures']))
            self.g['textures'].append(dict(source=len(self.g['images'])))
            self.g['images'].append(dict(name=name,bufferView=self.view(data.getvalue()),mimeType='image/png' if alpha is not None else 'image/jpeg'))
        self.g['materials'].append(mat)
        return len(self.g['materials'])-1
    def primitive(self,name,verts,tris,weights,mat,uvs=None,colors=None,norm=None):
        assert np.max(tris)<len(verts)
        j,w=compact(weights)
        a=dict(POSITION=self.attr(verts,'VEC3',bounds=True),
            NORMAL=self.attr(norm if norm is not None else normals(verts,tris),'VEC3'),
            JOINTS_0=self.attr(j,'VEC4',5121),WEIGHTS_0=self.attr(w,'VEC4'))
        if uvs is not None: a['TEXCOORD_0']=self.attr(uvs,'VEC2')
        if colors is not None: a['COLOR_0']=self.attr(colors,'VEC3')
        ix=self.attr(tris.flatten(),'SCALAR',5123 if len(verts)<65536 else 5125,34963)
        self.meshes.append(dict(name=name,primitives=[dict(attributes=a,indices=ix,material=mat)]))
        print(name,len(verts),len(tris))
    def save(self):
        inv=np.tile(np.eye(4),(len(rest),1,1))
        inv[:,3,:3]=-rest
        self.g['skins'].append(dict(name="Pivot",joints=list(range(len(names))),skeleton=0,
            inverseBindMatrices=self.attr(inv,'MAT4',target=None)))
        joints=[]
        for i,(name,parent,p) in enumerate(zip(names,parents,rest)):
            offset=(p if parent<0 else p-rest[parent]).round(9).tolist()
            node=dict(name=name,translation=offset)
            kids=[j for j,k in enumerate(parents) if k==i]
            if kids: node.update(children=kids)
            self.g['nodes'].append(node)
            joints.append(dict(name=name,parent=parent,offset=offset,restRotation=[0,0,0,1],restPosition=p.round(9).tolist()))
        for i,mesh in enumerate(self.meshes):
            self.g['scenes'][0]['nodes'].append(len(self.g['nodes']))
            self.g['nodes'].append(dict(name=mesh['name'],mesh=i,skin=0))
        (OUT/'athlete.glb').write_bytes(glb(self.g,self.bin))
        (OUT/'skeleton.json').write_text(json.dumps(dict(id='pivot-hm08-v1',unit='m',axes='right-handed, +Y up, +Z forward, +X anatomical left',joints=joints),indent=2)+'\n')
def normalize(x):
    return x/np.maximum(np.linalg.norm(x,axis=-1,keepdims=True),1e-10)
def normals(p,t):
    n=np.zeros_like(p)
    a,b,c=p[t].transpose(1,0,2)
    face=np.cross(b-a,c-a)
    for i in range(3): np.add.at(n,t[:,i],face)
    return normalize(n)
def indices(faces):
    return np.array([(f[0],f[k],f[k+1]) for f in faces for k in range(1,len(f)-1)])
def emit(model,name,p,faces,tex,w,mat,colors=None):
    pairs,ix=np.unique(indices(faces).reshape(-1,2),axis=0,return_inverse=True)
    tris=ix.reshape(-1,3)
    vi,ti=pairs.T
    normal=normals(p,vi[tris])[vi]
    model.primitive(name,p[vi],tris,w[vi],mat,tex[ti],None if colors is None else colors[vi],normal)

def attach(model,key,material):
    _,tex,g=obj(key)
    values,scales,bindings=[],np.ones(3),[]
    for line in (SOURCE/(key+'.mhclo')).read_text(errors='replace').splitlines():
        row=line.split()
        if not row: continue
        if row[0].endswith('_scale'):
            ax='xyz'.index(row[0][0])
            scales[ax]=abs(verts[int(row[1]),ax]-verts[int(row[2]),ax])/float(row[3])
        if row[0]=='delete_verts': break
        if row[0].isdigit():
            if len(row)==1:
                values.append(verts[int(row[0])])
                bindings.append(skin[int(row[0])])
            else:
                bary=np.array(row[3:6],float)
                ix=np.array(row[:3],int)
                values.append(bary@verts[ix]+scales*np.array(row[6:9],float))
                bindings.append(bary@skin[ix])
    w=np.zeros((len(values),len(names)))
    if key=='high-poly':
        left=np.array(values)[:,0]>0
        w[left,names.index('LeftEye')]=1
        w[~left,names.index('RightEye')]=1
    elif key=='eyelashes01':
        w=np.maximum(0,np.array(bindings))
    else:
        w[:,names.index('Head')]=1
    emit(model,key,meters(np.array(values)),[f for fs in g.values() for f in fs],tex,w,material)

# Cut sportswear panels from the pre-weighted helper cage. Clip at isocontours
# instead of removing whole polygons, interpolating the bind attributes too.
def cut(p,faces,w,distances):
    remap={}
    verts_out=[]
    weights_out=[]
    out=[]
    distances=list(distances)
    pos=list(p)
    wt=list(w)
    def ref(i):
        if i not in remap:
            remap[i]=len(verts_out)
            verts_out.append(pos[i])
            weights_out.append(wt[i])
        return remap[i]
    edge={}
    for f in faces:
        poly=[]
        for a,b in zip(f,[*f[1:],f[0]]):
            if distances[a]>=0: poly.append(ref(a))
            if (distances[a]>=0)!=(distances[b]>=0):
                key=(min(a,b),max(a,b))
                if key not in edge:
                    t=distances[a]/(distances[a]-distances[b])
                    edge[key]=len(verts_out)
                    verts_out.append((1-t)*pos[a]+t*pos[b])
                    weights_out.append((1-t)*wt[a]+t*wt[b])
                poly.append(edge[key])
        if len(poly)>2: out.append(poly)
    return np.array(verts_out),indices(out),np.array(weights_out)

def subdivide(faces,data):
    # Quad subdivision of the garment only. Smooth positions and weights together.
    unique,ids=np.unique(faces,return_inverse=True)
    f=ids.reshape(-1,4)
    data=data[unique]
    e,lookup=np.unique(np.sort(np.stack([f,np.roll(f,-1,axis=1)],axis=-1).reshape(-1,2),axis=1),axis=0,return_inverse=True)
    lookup=lookup.reshape(-1,4)
    mid=data[f].mean(1)
    half=data[e].mean(1)
    def average(ids,arr,size):
        ret=np.zeros((size,arr.shape[1]))
        np.add.at(ret,ids,arr)
        return ret/np.maximum(1,np.bincount(ids))[:,None]
    fp=average(f.ravel(),mid.repeat(4,axis=0),len(data))
    ep=average(e.ravel(),half.repeat(2,axis=0),len(data))
    edges=(half+average(lookup.ravel(),mid.repeat(4,axis=0),len(e)))*.5
    vertex=data+(fp+2*ep-3*data)/np.bincount(f.ravel())[:,None]
    faces2=np.stack([f,lookup+len(data),np.arange(len(mid))[:,None].repeat(4,axis=1)+len(data)+len(e),
                     np.roll(lookup,1,axis=1)+len(data)],axis=-1).reshape(-1,4)
    return faces2,np.concatenate([vertex,edges,mid])

def fields(p):
    x,y,z=p.T
    a=np.abs(x)
    # Collar, sleeve, waistband, hems and wrap boundaries in the bind pose.
    neck=1.551-y-.52*(z-.035)-np.maximum(z-.07,0)*.16+np.minimum(a,.11)*.14
    sleeve=.135-(a-.202)*.635+(y-1.456)*.768
    shirt=np.minimum.reduce([neck,np.maximum(.207-a,sleeve),y-1.017])
    waist=1.062-y+.17*np.abs(z)
    hem=y-.739-.045*np.clip((a-.147)/.088,0,1)**4
    shorts=np.minimum.reduce([waist,hem,.33-a])
    wrist=point('wrist.L')
    axis=normalize(wrist-point('lowerarm01.L'))
    palm=(np.stack([a,y,z],axis=1)-wrist)@axis
    # Let the thumb come through its own opening below its middle joint.
    thumb=point('finger1-2.L')
    along=(np.stack([a,y,z],axis=1)-thumb)@normalize(point('finger1-3.L')-thumb)
    thumb_hole=np.maximum(.012-along,a-.513+.25*(z-.306))
    wrap=np.minimum.reduce([palm+.095,.085-palm-(a-.56)*.20,a-.39,thumb_hole])
    return shirt,shorts,wrap,neck,sleeve,waist,hem,palm

def details(p,t,w,n,sections):
    # Trim the triangle soup to each stitch / panel boundary using scalars
    # evaluated on the *original* surface. Interpolate bind weights and normals
    # at each cut, so the trim moves with its garment, even around the shoulder.
    patches=[]
    for color,offset,planes in sections:
        d=np.column_stack([w,n,*planes])
        pos,tri=p,t
        for i in range(len(planes)):
            pos,tri,d=cut(pos,tri,d,d[:,w.shape[1]+3+i])
            if not len(tri): break
        if not len(tri): continue
        normal=normalize(d[:,w.shape[1]:w.shape[1]+3])
        patches.append((pos+offset*normal,tri,d[:,:w.shape[1]],np.ones_like(pos)*color,normal))
    return patches

def edge_lining(p,t,w,n,color,depth,trunks=False):
    # The fabric has a rolled edge. Bridge it to the inside instead of
    # leaving a visible slit between the skin and the garment.
    pairs=np.stack([t,np.roll(t,-1,axis=1)],axis=2).reshape(-1,2)
    _,index,count=np.unique(np.sort(pairs,axis=1),axis=0,return_index=True,return_counts=True)
    edges=pairs[index[count==1]]
    selected,base=np.unique(edges,return_inverse=True)
    a,b=base.reshape(-1,2).T
    shift=len(selected)
    faces=np.vstack([np.column_stack([b,a,a+shift]),np.column_stack([b,a+shift,b+shift])])
    x=p[selected]
    inner=x-depth*n[selected]
    if trunks:
        # Line the leg opening down to the thigh, avoiding a hollow view
        # through to the tucked-in jersey during high hip flexion.
        mask=x[:,1]<.835
        center=point('upperleg01.L')
        axis=point('lowerleg01.L')-center
        target=center+((x[mask,1]-center[1])/axis[1])[:,None]*axis
        target[:,0]*=np.sign(x[mask,0])
        inner[mask]=.58*x[mask]+.42*target+[0,.014,0]
    pos=np.vstack([x,inner])
    col=color[selected]
    return pos,faces,np.tile(w[selected],(2,1)),np.vstack([col*.55,col*.31]),normals(pos,faces)

def garments(m):
    q=np.array([[a for a,_ in f] for f in groups['helper-tights']])
    q,d=subdivide(q,np.column_stack([v,skin]))
    for i,name in enumerate(['Jersey','Trunks','Tape']):
        if i==2:
            q=np.array([[a for a,_ in f] for f in groups['body']])
            d=np.column_stack([v,skin])
        p,t,w=cut(d[:,:3],q,d[:,3:],fields(d[:,:3])[i])
        normal=normals(p,t)
        x,y,z=p.T
        a=np.abs(x)
        shirt,shorts,wrap,neck,sleeve,waist,hem,palm=fields(p)
        panels=[]
        if i==0:
            wave=np.sin(y*107+z*26+a*15)*np.exp(-np.abs(y-1.127)*10)
            tuck=np.clip((1.087-y)*35,0,1)
            p=p+normal*(.002+.004*wave-.013*tuck)[:,None]
            color=np.ones_like(p)*[.78,.068,.014]
            shade=np.clip((.08-np.abs(z-.017))*12,0,1)*np.clip((1.387-y)*14,0,1)
            color*=(1+.06*wave-.24*shade)[:,None]
            chest=x-.5*(y-1.384)
            panels=[
              ([.32,.021,.007],.0014,[.014-neck]),
              ([.37,.024,.009],.0015,[a-.212,.018-sleeve]),
              ([1,.337,.061],.0017,[a-.215,.029-sleeve,sleeve-.024]),
              ([1,.85,.74],.0018,[z-.1,chest-.080,.089-chest,y-1.376,1.398-y]),
              ([1,.85,.74],.0018,[z-.1,chest-.094,.103-chest,y-1.376,1.391-y])]
        elif i==1:
            # Give the lower panels room around the thigh. Keep the seam inside.
            wave=np.sin(x*130+z*30+y*14)+.35*np.sin((x-z)*222+y*17)
            depth=np.clip(waist*6,0,1)
            room=.008+.010*depth+.006*np.sin(y*25+x*13)*depth+.003*wave*depth
            room*=np.where((a<.055)&(np.abs(z)<.08)&(y<.925),.22,1)
            p=p+normal*room[:,None]
            # The central gusset follows both thighs and the pelvis.
            # Avoid a stretched crease when their long axes diverge.
            panel=.25*np.exp(-((a/.028)**2+((y-.892)/.055)**2+((z-.032)/.09)**2))
            w=w*(1-panel[:,None])
            w[:,names.index('Hips')]+=panel
            color=np.ones_like(p)*[.018,.027,.042]
            color*=1+.075*wave[:,None]
            seam=z+.009-(y-.86)*.18
            panels=[
              ([.009,.013,.021],.0016,[.048-waist]),
              ([.007,.011,.018],.0014,[.013-hem]),
              ([.042,.058,.081],.0018,[a-.173,.027-seam,seam+.027,waist-.049,hem-.014]),
              ([.89,.073,.016],.0026,[a-.18,.022-seam,seam+.022,.079-hem+.35*seam,hem-.062-.35*seam]),
              ([.88,.93,.97],.0026,[a-.18,.022-seam,seam+.022,.054-hem+.35*seam,hem-.049-.35*seam])]
        else:
            color=np.ones_like(p)*[.563,.566,.538]
            panels=[
              ([.012,.017,.024],.0013,[-palm-.063]),
              ([.86,.078,.012],.0015,[palm+.068,-.063-palm])]
            ridge=np.sin(palm*515+x*14)
            color*=1+ridge[:,None]*.115
            p=p+normal*(.0035+.0007*ridge)[:,None]
        n=normals(p,t)
        patches=details(p,t,w,n,panels)
        patches.append(edge_lining(p,t,w,n,color,(.008,.007,.005)[i],i==1))
        for pos,tri,wt,col,normal in patches:
            t=np.concatenate([t,tri+len(p)])
            p=np.concatenate([p,pos])
            w=np.concatenate([w,wt])
            color=np.concatenate([color,col])
            n=np.concatenate([n,normal])
        m.primitive(name,p,t,w,m.material(name,tiling=True,rough=.88),colors=np.clip(color,0,1),norm=n)
def hairline(p):
    x,y,z=p.T
    height=np.interp(z,[-.05,-.025,.005,.031,.056,.076,.09,.116,.14,.17],
        [1.645,1.664,1.703,1.723,1.725,1.714,1.716,1.748,1.758,1.759])
    return y-height-.004*np.sin(55*x)**2

def cropped_hair(m):
    # Subdivide only the scalp. Short, irregular tufts fade into the
    # temples. A fixed seed makes the binary asset reproducible.
    top=hairline(v)
    faces=indices(groups['body'])[:,:,0]
    faces=faces[(top[faces].max(1)>.0)]
    p,t,w=cut(v,faces,skin,top)
    for _ in range(2):
        edges=np.stack([t,np.roll(t,-1,axis=1)],axis=2).reshape(-1,2)
        e,inverse=np.unique(np.sort(edges,axis=1),axis=0,return_inverse=True)
        a,b,c=t.T
        ab,bc,ca=inverse.reshape(-1,3).T+len(p)
        t=np.vstack([np.column_stack(row) for row in ((a,ab,ca),(ab,b,bc),(bc,c,ca),(ab,bc,ca))])
        p=np.vstack([p,p[e].mean(1)])
    # Rigid to the head. Blend the high frequency normals with the scalp.
    base=normals(p,t)
    depth=np.clip(hairline(p)/.04,0,1)
    rng=np.random.default_rng(5544)
    strand=rng.random(len(p))
    d=.0004+(.006+.0022*strand)*depth+.0006*strand
    p+=base*d[:,None]
    n=normalize(.35*base+.65*normals(p,t))
    w=np.zeros((len(p),len(names)))
    w[:,names.index('Head')]=1
    shade=.53+.97*rng.random(len(p))+.1*strand
    color=shade[:,None]*[.0065,.0045,.0038]
    m.primitive('Crop',p,t,w,m.material('Crop',rough=.94),colors=color,norm=n)

def build():
    m=Model()
    shirt,shorts,wrap,*_=fields(v)
    inside=(shirt>.022)|(shorts>.023)|(wrap>.016)
    faces=[f for f in groups['body'] if not all(inside[a] for a,_ in f)]
    color=np.ones_like(v)
    # Close-cropped fade following the temples and occiput.
    fade=np.clip((hairline(v)+.022)/.025,0,1)
    color*=1-.84*fade[:,None]
    emit(m,'Skin',v,faces,uv,skin,m.material('Skin','young_darkskinned_male_diffuse.png',rough=.62),color)
    attach(m,'high-poly',m.material('Eyes','brown_eye.png',color=(.58,.62,.65),rough=.3,alpha=.5,size=512))
    attach(m,'eyebrow001',m.material('Brows','eyebrow001.png',alpha=.26,size=256))
    attach(m,'eyelashes01',m.material('Lashes','eyelashes01.png',alpha=.44,size=256))
    cropped_hair(m)
    garments(m)
    m.save()
if __name__=='__main__':
    build()

