import Foundation
import Metal
import MetalPerformanceShaders
import CoreGraphics
import CoreText
import ImageIO
import simd
import UniformTypeIdentifiers

typealias F3 = SIMD3<Float>
setvbuf(stdout, nil, _IOLBF, 0)
var args:[String:String]=[:]; do { var i=1; let a=CommandLine.arguments; while i<a.count { let k=a[i].replacingOccurrences(of:"--",with:""); if i+1<a.count { args[k]=a[i+1] }; i+=2 } }
func argI(_ k:String,_ d:Int)->Int { Int(args[k] ?? "") ?? d }
func argF(_ k:String,_ d:Float)->Float { Float(args[k] ?? "") ?? d }

// ---------- rng / noise ----------
struct Rand { var s:UInt64; init(_ x:UInt64){s=x &* 0x9E3779B97F4A7C15 | 1}
  mutating func f()->Float { s ^= s<<13; s ^= s>>7; s ^= s<<17; return Float((s &* 0x2545F4914F6CDD1D)>>40)/Float(1<<24) }
  mutating func r(_ a:Float,_ b:Float)->Float { a+(b-a)*f() } }
@inline(__always) func hsh(_ x:Int32,_ y:Int32,_ z:Int32)->Float { let a:UInt32=UInt32(bitPattern:x) &* 374761393; let b:UInt32=UInt32(bitPattern:y) &* 668265263; let c:UInt32=UInt32(bitPattern:z) &* 1442695041
  var h:UInt32=a &+ b; h=h &+ c; let s1:UInt32=h>>UInt32(13); h=h^s1; h=h &* UInt32(1274126177); let s2:UInt32=h>>UInt32(16); h=h^s2; let m:UInt32=h & 0xffffff; return Float(m)/16777215 }
@inline(__always) func mixf(_ a:Float,_ b:Float,_ t:Float)->Float { a+(b-a)*t }
@inline(__always) func sst(_ a:Float,_ b:Float,_ x:Float)->Float { let t=max(0,min(1,(x-a)/(b-a))); return t*t*(3-2*t) }
func vn(_ p:F3)->Float { let i=floor(p); var f:F3=p-i; let six=F3(repeating:6),fif=F3(repeating:15),ten=F3(repeating:10); let f1:F3=f*six-fif; let f2:F3=f*f1+ten; f=f*f*f*f2; let x=Int32(i.x),y=Int32(i.y),z=Int32(i.z)
  let a=mixf(mixf(hsh(x,y,z),hsh(x&+1,y,z),f.x),mixf(hsh(x,y&+1,z),hsh(x&+1,y&+1,z),f.x),f.y)
  let b=mixf(mixf(hsh(x,y,z&+1),hsh(x&+1,y,z&+1),f.x),mixf(hsh(x,y&+1,z&+1),hsh(x&+1,y&+1,z&+1),f.x),f.y); return mixf(a,b,f.z) }
func fbm(_ q:F3,_ o:Int)->Float { var p=q,s:Float=0,a:Float=0.5,t:Float=0; for _ in 0..<o { s+=a*vn(p); t+=a; p=F3(p.x*1.6+p.z*1.2+5.3,p.y*2+1.7,p.z*1.6-p.x*1.2-3.1); a*=0.5 }; return s/t }
func ridged(_ q:F3,_ o:Int)->Float { var p=q,s:Float=0,a:Float=0.5,t:Float=0,w:Float=1; for _ in 0..<o { var n=1-abs(vn(p)*2-1); n*=n; n*=w; w=max(0,min(1,n*1.9)); s+=a*n; t+=a; p=F3(p.x*1.6+p.z*1.2+5.3,p.y*2+1.7,p.z*1.6-p.x*1.2-3.1); a*=0.5 }; return s/t }

// ---------- mesh ----------
struct Mesh { var v:[Float]=[]; var i:[UInt32]=[]
  var count:Int { v.count/8 }
  mutating func add(_ p:F3,_ n:F3,_ a:SIMD2<Float> = .zero)->UInt32 { v.append(contentsOf:[p.x,p.y,p.z,n.x,n.y,n.z,a.x,a.y]); return UInt32(v.count/8-1) }
  mutating func tri(_ a:F3,_ b:F3,_ c:F3,_ n:F3?=nil,_ u:SIMD2<Float> = .zero){ let m=n ?? normalize(cross(b-a,c-a)); let x=add(a,m,u),y=add(b,m,u),z=add(c,m,u); i += [x,y,z] }
  mutating func quad(_ a:F3,_ b:F3,_ c:F3,_ d:F3,_ n:F3?=nil,_ u:SIMD2<Float> = .zero){ let m=n ?? normalize(cross(b-a,c-a)); let x=add(a,m,u),y=add(b,m,u),z=add(c,m,u),w=add(d,m,u); i += [x,y,z,x,z,w] }
  mutating func box(_ c:F3,_ h:F3,_ rot:simd_quatf = simd_quatf(angle:0,axis:F3(0,1,0))){ let ax=[rot.act(F3(h.x,0,0)),rot.act(F3(0,h.y,0)),rot.act(F3(0,0,h.z))]
    for k in 0..<3 { for s:Float in [-1,1] { let n=ax[k]*s,u=ax[(k+1)%3],w=ax[(k+2)%3]; quad(c+n-u-w,c+n+u-w,c+n+u+w,c+n-u+w,normalize(n)) } } }
  mutating func cyl(_ a:F3,_ b:F3,_ r0:Float,_ r1:Float,_ seg:Int=8,_ cap:Bool=true){ let d=normalize(b-a); let t=normalize(abs(d.y)<0.9 ? cross(d,F3(0,1,0)):cross(d,F3(1,0,0))); let s=cross(d,t); var pr:[(UInt32,UInt32)]=[]
    for k in 0...seg { let an=Float(k)/Float(seg)*2*Float.pi; let n=t*cos(an)+s*sin(an); pr.append((add(a+n*r0,n),add(b+n*r1,n))) }
    for k in 0..<seg { i += [pr[k].0,pr[k].1,pr[k+1].1,pr[k].0,pr[k+1].1,pr[k+1].0] }
    if cap { for k in 0..<seg { let f={(q:Int)->F3 in let an=Float(q)/Float(seg)*2*Float.pi; return t*cos(an)+s*sin(an)}; tri(b,b+f(k)*r1,b+f(k+1)*r1,d); tri(a,a+f(k)*r0,a+f(k+1)*r0,-d) } } }
  mutating func ball(_ c:F3,_ r:F3,_ seg:Int=14){ var id:[[UInt32]]=[]; for a in 0...seg { var row:[UInt32]=[]; let th=Float(a)/Float(seg)*Float.pi; for b in 0...(seg*2) { let ph=Float(b)/Float(seg)*Float.pi; let n=F3(sin(th)*cos(ph),cos(th),sin(th)*sin(ph)); row.append(add(c+n*r,normalize(n/r))) }; id.append(row) }
    for a in 0..<seg { for b in 0..<(seg*2) { i += [id[a][b],id[a+1][b],id[a+1][b+1],id[a][b],id[a+1][b+1],id[a][b+1]] } } }
  mutating func lathe(_ pr:[SIMD2<Float>],_ seg:Int=360){ for k in 0..<(pr.count-1) { let a=pr[k],b=pr[k+1]; let d=normalize(b-a); let n2=SIMD2<Float>(d.y,-d.x); var ids:[(UInt32,UInt32)]=[]
      for s in 0...seg { let an=Float(s)/Float(seg)*2*Float.pi; let c=cos(an),q=sin(an); let n=F3(-n2.x*c,-n2.y,-n2.x*q); ids.append((add(F3(a.x*c,a.y,a.x*q),n),add(F3(b.x*c,b.y,b.x*q),n))) }
      for s in 0..<seg { i += [ids[s].0,ids[s].1,ids[s+1].1,ids[s].0,ids[s+1].1,ids[s+1].0] } } }
  // regular grid with smooth normals; toward: normals are flipped to face this field
  mutating func grid(_ nu:Int,_ nv:Int,_ f:(Int,Int)->F3,aux:((Int,Int)->SIMD2<Float>)? = nil,keep:((F3)->Bool)? = nil,face:(F3)->F3){
    var P=[F3](repeating:.zero,count:(nu+1)*(nv+1)); P.withUnsafeMutableBufferPointer { b in let q=UncheckedSendable(b); DispatchQueue.concurrentPerform(iterations:nv+1){ j in for i in 0...nu { q.v[j*(nu+1)+i]=f(i,j) } } }
    var map=[UInt32](repeating:.max,count:P.count)
    func id(_ i:Int,_ j:Int)->UInt32 { let k=j*(nu+1)+i; if map[k] != .max { return map[k] }; let du=P[j*(nu+1)+min(nu,i+1)]-P[j*(nu+1)+max(0,i-1)], dv=P[min(nv,j+1)*(nu+1)+i]-P[max(0,j-1)*(nu+1)+i]; var n=cross(du,dv); let l=length(n); n = l>1e-12 ? n/l : F3(0,1,0); if dot(n,face(P[k]))<0 { n = -n }; map[k]=add(P[k],n,aux?(i,j) ?? .zero); return map[k] }
    for j in 0..<nv { for i in 0..<nu { let a=P[j*(nu+1)+i],b=P[j*(nu+1)+i+1],c=P[(j+1)*(nu+1)+i+1],d=P[(j+1)*(nu+1)+i]; if let k=keep, !(k(a)&&k(b)&&k(c)&&k(d)) { continue }; let x=id(i,j),y=id(i+1,j),z=id(i+1,j+1),w=id(i,j+1); self.i += [x,y,z,x,z,w] } } }
}
struct UncheckedSendable<T>:@unchecked Sendable { let v:T; init(_ x:T){v=x} }

// ---------- fields ----------
let R:Float=10, N=1300, EXT:Float=10.1; let CELL=2*EXT/Float(N-1); var WL:Float = -5
@inline(__always) func gx(_ i:Int)->Float { -EXT+Float(i)*CELL }
func ell(_ x:Float,_ z:Float,_ cx:Float,_ cz:Float,_ rx:Float,_ rz:Float)->Float { let a=(x-cx)/rx,b=(z-cz)/rz; return sqrt(a*a+b*b) }
func field(_ f:(Float,Float)->Float)->[Float] { var a=[Float](repeating:0,count:N*N); a.withUnsafeMutableBufferPointer { b in let q=UncheckedSendable(b); DispatchQueue.concurrentPerform(iterations:N){ j in for i in 0..<N { q.v[j*N+i]=f(gx(i),gx(j)) } } }; return a }
func erode(_ A:inout [Float],_ drops:Int){
  var rn=Rand(77); let sc:Float=1/9.0; A.withUnsafeMutableBufferPointer { m in
    for k in 0..<(N*N) { m[k]*=sc }
    var br:[(Int,Float)]=[]; var tw:Float=0; let rad=3; for y in -rad...rad { for x in -rad...rad { let d=sqrt(Float(x*x+y*y)); if d<Float(rad) { br.append((y*N+x,Float(rad)-d)); tw+=Float(rad)-d } } }; br=br.map{($0.0,$0.1/tw)}
    for _ in 0..<drops { var px=rn.f()*Float(N-10)+5,py=rn.f()*Float(N-10)+5; var dx:Float=0,dy:Float=0,sp:Float=1,wa:Float=1,sed:Float=0
      for _ in 0..<48 { let ix=Int(px),iy=Int(py); let u=px-Float(ix),v=py-Float(iy); let k=iy*N+ix; let a=m[k],b=m[k+1],c=m[k+N],d=m[k+N+1]
        let gX=(b-a)*(1-v)+(d-c)*v,gY=(c-a)*(1-u)+(d-b)*u; let h=a*(1-u)*(1-v)+b*u*(1-v)+c*(1-u)*v+d*u*v
        dx=dx*0.06-gX*0.94; dy=dy*0.06-gY*0.94; let l=sqrt(dx*dx+dy*dy); if l<1e-9 { break }; dx/=l; dy/=l; px+=dx; py+=dy
        if px<5||py<5||px>Float(N-6)||py>Float(N-6) { break }
        let jx=Int(px),jy=Int(py); let s=px-Float(jx),t=py-Float(jy); let q=jy*N+jx; let nh=m[q]*(1-s)*(1-t)+m[q+1]*s*(1-t)+m[q+N]*(1-s)*t+m[q+N+1]*s*t
        let dh=nh-h; let cap=max(-dh*sp*wa*4.2,0.0006*0.1)
        if sed>cap||dh>0 { let dep=dh>0 ? min(dh,sed):(sed-cap)*0.3; sed-=dep; m[k]+=dep*(1-u)*(1-v); m[k+1]+=dep*u*(1-v); m[k+N]+=dep*(1-u)*v; m[k+N+1]+=dep*u*v }
        else { let er=min((cap-sed)*0.3,-dh); for (o,w) in br { m[k+o]-=er*w }; sed+=er }
        sp=sqrt(max(0,sp*sp-dh*4)); wa*=0.985 } }
    for k in 0..<(N*N) { m[k]/=sc } } }
func samp(_ m:[Float],_ x:Float,_ z:Float)->Float { let u=max(0,min(Float(N)-1.001,(x+EXT)/CELL)),v=max(0,min(Float(N)-1.001,(z+EXT)/CELL)); let i=Int(u),j=Int(v); let a=u-Float(i),b=v-Float(j); return mixf(mixf(m[j*N+i],m[j*N+i+1],a),mixf(m[(j+1)*N+i],m[(j+1)*N+i+1],a),b) }

// ---------- scene items ----------
struct Item { var mesh:Int; var mat:UInt32; var seed:Float; var m:simd_float4x4; var col:F3 = F3(1,1,1) }
var meshes:[Mesh]=[]; var items:[Item]=[]; var lights:[(F3,Float,F3,F3)]=[]
func reg(_ m:Mesh)->Int { meshes.append(m); return meshes.count-1 }
enum M:UInt32 { case terrain=0,wall,skirt,agate,rind,crystal,water,foam,needle,bark,rock,wood,roof,window,walnut,brass,table,cloth,lantern,grass,plaque,stone,paint,emit,metal,leaf,oakbark,book,skin,shell,snow,brick,glassy }
@discardableResult func put(_ me:Int,_ ma:M,_ m:simd_float4x4 = matrix_identity_float4x4,_ seed:Float=0,_ col:F3 = F3(1,1,1))->Int { items.append(Item(mesh:me,mat:ma.rawValue,seed:seed,m:m,col:col)); return items.count-1 }
func xf(_ p:F3,_ q:simd_quatf,_ s:F3)->simd_float4x4 { let r=simd_float3x3(q); return simd_float4x4(SIMD4(r.columns.0*s.x,0),SIMD4(r.columns.1*s.y,0),SIMD4(r.columns.2*s.z,0),SIMD4(p,1)) }
func xs(_ p:F3,_ q:simd_quatf,_ s:Float)->simd_float4x4 { xf(p,q,F3(repeating:s)) }
func ry(_ a:Float)->simd_quatf { simd_quatf(angle:a,axis:F3(0,1,0)) }
func rq(_ a:Float,_ ax:F3)->simd_quatf { simd_quatf(angle:a,axis:normalize(ax)) }
let t0=Date()
func clampR(_ x:Float,_ z:Float)->SIMD2<Float> { let l=sqrt(x*x+z*z); return l>R && l<R+CELL*1.5 ? SIMD2(x,z)*(R/l):SIMD2(x,z) }
func terrainMesh(_ h:(Float,Float)->Float,_ keep:@escaping (F3)->Bool)->Mesh { var m=Mesh(); m.grid(N-1,N-1,{i,j in let q=clampR(gx(i),gx(j)); return F3(q.x,h(q.x,q.y),q.y)},keep:{p in p.x*p.x+p.z*p.z<=R*R*1.0001 && keep(p)},face:{_ in F3(0,1,0)}); return m }
func skirtMesh(_ h:(Float,Float)->Float)->Mesh { var s=Mesh(); let n=2400; s.grid(n,60,{i,j in let a=Float(i)/Float(n)*2*Float.pi; let x=R*cos(a),z=R*sin(a); return F3(x,mixf(h(x*0.9995,z*0.9995),-0.62,Float(j)/60),z)},aux:nil,face:{p in F3(p.x,0,p.z)}); for k in 0..<s.count { let x=s.v[k*8],y=s.v[k*8+1],z=s.v[k*8+2]; s.v[k*8+6]=h(x*0.9995,z*0.9995)-y }; return s }
func waterMesh(_ ground:@escaping (Float,Float)->Float)->Mesh { var w=Mesh(); let q=900; let cs=2*EXT/Float(q); w.grid(q,q,{i,j in var x = -EXT+Float(i)*cs,z = -EXT+Float(j)*cs; let l=sqrt(x*x+z*z); if l>R && l<R+cs*1.5 { x*=R/l; z*=R/l }; return F3(x,WL,z)},keep:{p in p.x*p.x+p.z*p.z<=R*R*1.0002 && ground(p.x,p.z)<WL+0.07},face:{_ in F3(0,1,0)}); let n=2400
  for k in 0..<n { let a0=Float(k)/Float(n)*2*Float.pi,a1=Float(k+1)/Float(n)*2*Float.pi; let p=F3(R*cos(a0),0,R*sin(a0)),r=F3(R*cos(a1),0,R*sin(a1)); let h0=ground(p.x*0.9995,p.z*0.9995),h1=ground(r.x*0.9995,r.z*0.9995); if h0<WL && h1<WL { let y=F3(0,1,0); w.quad(p*1.0004+y*(h0-0.01),r*1.0004+y*(h1-0.01),r*1.0004+y*WL,p*1.0004+y*WL,normalize(F3(p.x+r.x,0,p.z+r.z))) } }; return w }
func normalOf(_ h:(Float,Float)->Float,_ x:Float,_ z:Float)->F3 { let e:Float=0.05; return normalize(F3(h(x-e,z)-h(x+e,z),2*e,h(x,z-e)-h(x,z+e))) }

func conifer(_ seed:UInt64,_ larch:Bool)->(Mesh,Mesh){ var rn=Rand(seed); var tr=Mesh(),nd=Mesh(); tr.cyl(F3(0,-0.05,0),F3(0,0.97,0),0.016,0.002,7,false); let layers=larch ? 30:38; let wid:Float=larch ? 0.20:rn.r(0.19,0.25)
  for l in 0..<layers { let t=Float(l)/Float(layers); let y=0.07+0.92*pow(t,0.93); let nb=larch ? 7:9; for _ in 0..<nb { let an=rn.f()*2*Float.pi; let len=wid*pow(1-t,0.82)*rn.r(0.62,1.12)+0.014; let dir=F3(cos(an),0,sin(an)); let sd=F3(-sin(an),0,cos(an)); let droop=rn.r(0.25,0.6)*(1-t*0.7); let up=rn.r(0.0,0.25)+t*0.5
      func bp(_ s:Float)->F3 { F3(0,y,0)+dir*(len*s)+F3(0,1,0)*(len*(up*s-droop*s*s*1.25)) }
      tr.cyl(bp(0),bp(0.8),0.0028*(1-t)+0.0008,0.0006,3,false)
      let k=max(5,Int(len*95)); for q in 0..<k { let s=(Float(q)+rn.f())/Float(k); let p=bp(0.12+0.88*s); let nl=(larch ? 0.030:0.042)*(1.15-0.75*s)*rn.r(0.7,1.2); for g:Float in [-1,0,1] { var d=dir*(g==0 ? 0.5:0.75)+sd*g*rn.r(0.7,1.1)+F3(0,rn.r(-0.35,0.25)+(g==0 ? 0.7:0),0); d=normalize(d); let w=normalize(cross(d,F3(rn.r(-0.5,0.5),1,rn.r(-0.5,0.5))))*rn.r(0.0032,0.0058); let e=p+d*nl; let m=normalize(cross(w,d)); let sh=0.35+0.65*s; let a=nd.add(p-w*0.5,m,SIMD2(sh*0.6,0)),b=nd.add(p+w*0.5,m,SIMD2(sh*0.6,0)),c=nd.add(p+d*nl*0.6+w,m,SIMD2(sh,0)),c2=nd.add(p+d*nl*0.6-w,m,SIMD2(sh,0)),h=nd.add(e,m,SIMD2(sh*1.1,0)); nd.i += [a,b,c,a,c,c2,c2,c,h] } } } }
  return (tr,nd) }
var trees:[(Int,Int)]=[]; for k in 0..<7 { let (t,n)=conifer(UInt64(100+k),k>=5); trees.append((reg(t),reg(n))); if k==0 { print("tree tris",n.i.count/3) } }
var blobs:[Int]=[]; for k in 0..<6 { var m=Mesh(); let o=Float(k)*17; m.grid(72,36,{i,j in let th=Float(j)/36*Float.pi,ph=Float(i)/72*2*Float.pi; let n=F3(sin(th)*cos(ph),cos(th),sin(th)*sin(ph)); var r:Float=0.75+0.7*(fbm(n*1.3+o,3)-0.5)+0.25*(fbm(n*5+o,3)-0.5); for c in 0..<7 { let d=normalize(F3(hsh(Int32(k),Int32(c),1)-0.5,hsh(Int32(k),Int32(c),2)-0.5,hsh(Int32(k),Int32(c),3)-0.5)); r=min(r,0.62/max(0.05,dot(n,d))) }; return n*r},face:{$0}); blobs.append(reg(m)) }
var tufts:[Int]=[]; for k in 0..<5 { var m=Mesh(); var rn=Rand(UInt64(900+k)); for _ in 0..<16 { let a=rn.f()*2*Float.pi; let p=F3(cos(a),0,sin(a))*rn.f()*0.35; let d=F3(cos(a),0,sin(a))*rn.r(0.1,0.6); let s=F3(-sin(a),0,cos(a))*0.035; let h=rn.r(0.5,1.0); let q=p+d*0.35+F3(0,h*0.6,0),e=p+d+F3(0,h,0); let n=normalize(cross(s,q-p)); let x=m.add(p-s,n,SIMD2(0.1,0)),y=m.add(p+s,n,SIMD2(0.1,0)),z=m.add(q+s*0.7,n,SIMD2(0.6,0)),w=m.add(q-s*0.7,n,SIMD2(0.6,0)),t=m.add(e,n,SIMD2(0.9,0)); m.i += [x,y,z,x,z,w,w,z,t]; if k>=3 && rn.f()<0.4 { m.ball(e,F3(repeating:0.09),3); for c in (m.count-28)..<m.count { m.v[c*8+6]=1 } } }; tufts.append(reg(m)) }
func cabin(_ at:F3,_ q:simd_quatf,_ S:Float){ var wd=Mesh(),rf=Mesh(),st=Mesh(),wi=Mesh(),dk=Mesh(); let hx:Float=0.42,hz:Float=0.31,wh:Float=0.36; let lr:Float=0.024
  var y:Float=0.03; while y<wh { wd.cyl(F3(-hx-0.05,y,hz),F3(hx+0.05,y,hz),lr,lr,10); wd.cyl(F3(-hx-0.05,y,-hz),F3(hx+0.05,y,-hz),lr,lr,10); wd.cyl(F3(-hx,y+lr,-hz-0.05),F3(-hx,y+lr,hz+0.05),lr,lr,10); wd.cyl(F3(hx,y+lr,-hz-0.05),F3(hx,y+lr,hz+0.05),lr,lr,10); y+=lr*1.92 }
  let rh:Float=0.30; for s:Float in [-1,1] { for k in 0..<7 { let t=Float(k)/7; let w=hz*(1-t); wd.cyl(F3(s*hx,wh+t*rh+0.01,-w),F3(s*hx,wh+t*rh+0.01,w),lr,lr,8) } }
  var rn=Rand(66); for s:Float in [-1,1] { let e=F3(0,wh-0.075,s*(hz+0.13)),t=F3(0,wh+rh+0.035,0); let nrm=normalize(F3(0,hz+0.13,s*(rh+0.11))); let rows=11; for r in 0..<rows { var x = -hx-0.12; while x<hx+0.10 { let w=rn.r(0.030,0.052); let c=mix(e,t,t:(Float(r)+0.5)/Float(rows)); let q=simd_quatf(from:F3(0,1,0),to:normalize(nrm+F3(0,0.10,0)*(-1)+F3(rn.r(-0.02,0.02),0,0))); rf.box(c+F3(x+w/2,0,0)+nrm*(0.012+rn.r(0,0.005)),F3(w*0.47,0.006,0.030),q); x+=w } }; rf.box(mix(e,t,t:0.5),F3(hx+0.10,0.008,length(t-e)*0.49),simd_quatf(from:F3(0,1,0),to:nrm)) }
  for k in 0..<60 { let a=Float(k%6),b=Float(k/6); st.box(F3(hx-0.14+(a<3 ? (a-1)*0.045:(a-4)*0.045),0.36+b*0.045,-0.09+(a<3 ? -0.04:0.04)),F3(0.024,0.022,0.040)*rn.r(0.85,1.08),ry(rn.r(-0.12,0.12))) }
  st.box(F3(0,-0.03,0),F3(hx+0.04,0.05,hz+0.04))
  // windows + door on the lake side (+z) and gable end
  for (x,w):(Float,Float) in [(-0.22,0.075),(0.24,0.075)] { wi.box(F3(x,0.20,hz+0.018),F3(w,0.062,0.010)); for d:Float in [-1,0,1] { wd.box(F3(x+d*w,0.20,hz+0.030),F3(0.007,0.074,0.008)); wd.box(F3(x,0.20+d*0.066,hz+0.030),F3(w+0.008,0.007,0.008)) } }
  wi.box(F3(hx+0.018,0.21,0),F3(0.010,0.062,0.075)); for d:Float in [-1,0,1] { wd.box(F3(hx+0.03,0.21,d*0.075),F3(0.008,0.07,0.007)); wd.box(F3(hx+0.03,0.21+d*0.066,0),F3(0.008,0.007,0.08)) }
  dk.box(F3(0.01,0.135,hz+0.024),F3(0.055,0.115,0.012)); dk.box(F3(0,0.0,hz+0.17),F3(hx+0.05,0.012,0.15)); for x:Float in [-0.42,-0.14,0.16,0.42] { dk.cyl(F3(x,-0.1,hz+0.29),F3(x,0.10,hz+0.29),0.012,0.011,8) }; rf.box(F3(0,0.315,hz+0.10),F3(hx+0.10,0.008,0.075),simd_quatf(angle:0.16,axis:F3(1,0,0)))
  let m=xf(at+F3(0,0.03,0),q,F3(repeating:S)); put(reg(wd),.wood,m,1); put(reg(rf),.roof,m); put(reg(st),.stone,m); put(reg(wi),.window,m); put(reg(dk),.wood,m,0.8)
  func wp(_ p:F3)->F3 { at+F3(0,0.03,0)+q.act(p*S) }
  for x:Float in [-0.22,0.24] { lights.append((wp(F3(x,0.20,hz+0.11)),0.04,F3(1,0.5,0.17)*0.03,F3(1,0.48,0.15)*0.34)) }; lights.append((wp(F3(hx+0.11,0.20,0)),0.04,F3(1,0.5,0.17)*0.03,F3(1,0.48,0.15)*0.34))
}
let boat:Int={   var b=Mesh(); func hull(_ off:Float)->((Int,Int)->F3) { {i,j in let t=Float(i)/40*2-1; let c=Float(j)/20*2-1; let w=(0.115-off)*pow(max(0,1-pow(abs(t),2.6)),0.62)+0.003; let sheer=0.085+0.050*t*t; let dep=(0.085-off)*(1-pow(abs(t),4)*0.55); let a=abs(c); return F3(t*(0.36-off),sheer-dep*(1-pow(a,2.6))-0.03,(c<0 ? -1:1)*w*pow(a,0.62)) } }
  b.grid(40,20,hull(0),face:{p in F3(p.x*0.2,-0.3,p.z*4)}); b.grid(40,20,hull(0.012),face:{p in F3(0,0.3,-p.z*4)})
  for s:Float in [-1,1] { for k in 0..<40 { let f=hull(0.004); b.cyl(f(k,s<0 ? 0:20),f(k+1,s<0 ? 0:20),0.0085,0.0085,6,false) } }; for x:Float in [-0.17,0.04,0.2] { b.box(F3(x,0.035,0),F3(0.024,0.006,0.095)) }
  return reg(b) }()
// explorer: ~0.23 units tall, standing, lantern in the right hand. returns lantern position
@discardableResult func explorer(_ at:F3,_ q:simd_quatf,_ s:Float,_ coatCol:Float=1,_ power:Float=1)->F3 {   var coat=Mesh(),skin=Mesh(),dark=Mesh(),lan=Mesh(),pole=Mesh(); // explorer standing, looking up
  dark.cyl(F3(0.02,0.0,-0.018),F3(0.025,0.085,-0.013),0.012,0.013,10); dark.cyl(F3(0.02,0.0,0.018),F3(0.025,0.085,0.013),0.012,0.013,10)
  coat.cyl(F3(0.025,0.065,0),F3(0.022,0.165,0),0.034,0.023,16); coat.ball(F3(0.022,0.165,0),F3(0.024,0.016,0.028),10); coat.cyl(F3(0.022,0.160,0.024),F3(0.085,0.170,0.045),0.010,0.008,8); coat.cyl(F3(0.022,0.160,-0.024),F3(0.03,0.10,-0.040),0.010,0.008,8)
  skin.ball(F3(0.024,0.198,0),F3(0.0165,0.019,0.0155),12); skin.ball(F3(0.088,0.171,0.046),F3(repeating:0.0085),8); dark.cyl(F3(0.020,0.204,0),F3(0.0185,0.208,0),0.031,0.030,18); dark.cyl(F3(0.0185,0.206,0),F3(0.016,0.226,0),0.0165,0.013,14)
  pole.cyl(F3(0.088,0.10,0.046),F3(0.092,0.255,0.048),0.0032,0.0030,6); pole.cyl(F3(0.092,0.252,0.048),F3(0.135,0.250,0.060),0.0028,0.0026,6); lan.ball(F3(0.135,0.222,0.060),F3(0.010,0.014,0.010),10); pole.cyl(F3(0.135,0.236,0.060),F3(0.135,0.244,0.060),0.012,0.003,10); pole.cyl(F3(0.135,0.203,0.060),F3(0.135,0.209,0.060),0.011,0.011,10)
  let fm=xs(at,q,s); put(reg(coat),.cloth,fm,coatCol); put(reg(skin),.cloth,fm,2); put(reg(dark),.cloth,fm,0); put(reg(pole),.wood,fm,0.7); put(reg(lan),.lantern,fm); let lp=at+q.act(F3(0.135,0.222,0.060)*s); lights.append((lp,0.03,F3(1,0.6,0.25)*0.05*power,F3(1,0.55,0.20)*power)); return lp }
func plinth(){ var p=Mesh(); p.lathe([SIMD2(0,-0.6),SIMD2(10.72,-0.6)]); var pr:[SIMD2<Float>]=[]; for k in 0...14 { let a=Float(k)/14*Float.pi/2; pr.append(SIMD2(10.72+0.22*sin(a),-0.6-0.22*(1-cos(a)))) }; pr += [SIMD2(10.94,-0.94),SIMD2(10.86,-0.98),SIMD2(10.86,-1.98),SIMD2(10.94,-2.02)]; for k in 0...12 { let a=Float(k)/12*Float.pi/2; pr.append(SIMD2(10.94+0.36*(1-cos(a)),-2.02-0.24*sin(a))) }; pr += [SIMD2(11.30,-2.42)]; p.lathe(pr); put(reg(p),.walnut)
  var b=Mesh(); func ring(_ r:Float,_ y:Float,_ w:Float){ var q:[SIMD2<Float>]=[]; for k in 0...18 { let a=Float(k)/18*2*Float.pi; q.append(SIMD2(r-cos(a)*w,y+sin(a)*w)) }; b.lathe(q,480) }; ring(10.08,-0.585,0.055); ring(10.90,-0.965,0.04); ring(10.90,-1.995,0.04); put(reg(b),.brass)
  var g=Mesh(); let hw:Float=0.255; g.grid(80,8,{i,j in let a=Float.pi/2+hw-2*hw*Float(i)/80; return F3(10.885*cos(a),-1.16-0.62*Float(j)/8,10.885*sin(a))},aux:{i,j in SIMD2(Float(i)/80,Float(j)/8)},face:{F3($0.x,0,$0.z)}); put(reg(g),.plaque)
  var t=Mesh(); t.quad(F3(-300,-2.42,-300),F3(-300,-2.42,300),F3(300,-2.42,300),F3(300,-2.42,-300),F3(0,1,0)); put(reg(t),.table) }

struct Cfg { var title="",sub="walk around it"; var sun=F3(-0.80,0.50,0.62),sunCol=F3(1,0.70,0.42)*7.4,moon=F3(0.62,0.72,-0.62),moonCol=F3(0.34,0.52,1)*1.0
  var elF:Float=0.235,elB:Float=0.118,dF:Float=37,dB:Float=33,yF:Float=1.8,yB:Float=2.4,foF:Float=5.2,foB:Float=3.6,lens:Float=0.075,fov:Float=27
  var dk0:Float=0.16,dk1:Float=0.82,kdMin:Float=0.02,exN:Float=1.75,knDay:Float=0.15,exD:Float=1
  var shot:((Float)->(Float,Float,F3))?=nil // eased 0..1 -> angle deg, zoom, look-at
  var animate:((Float)->Void)?=nil }      // loop phase 0..1; edits items
var cfg=Cfg()

// ---------- helpers for hills that are split open at the back ----------
func wallMesh(_ W:(Float,Float)->Float,_ hA:@escaping (Float,Float)->Float,_ top:Float,_ inside:@escaping (Float,Float)->Bool)->Mesh { var w=Mesh(); let nu=1300,nv=900; let X0:Float=9.95
  w.grid(nu,nv,{i,j in let x = -X0+2*X0*Float(i)/Float(nu); let y=mixf(-0.3,top,Float(j)/Float(nv)); return F3(x,y,max(W(x,y),-sqrt(max(0,R*R-x*x))))},keep:{p in !inside(p.x,p.y) && p.x*p.x+p.z*p.z<R*R && p.y<max(hA(p.x,p.z),max(hA(p.x,p.z+0.03),hA(p.x,p.z-0.02)))+0.02},face:{_ in F3(0,0.2,-1)}); return w }
func aimUp(_ d:F3)->simd_quatf { d.y < -0.9999 ? simd_quatf(angle:.pi,axis:F3(1,0,0)):simd_quatf(from:F3(0,1,0),to:normalize(d)) }
func scatter(_ seed:UInt64,_ tries:Int,_ h:(Float,Float)->Float,_ f:(F3,F3,inout Rand)->Void){ var rn=Rand(seed); for _ in 0..<tries { let x=rn.r(-9.75,9.75),z=rn.r(-9.75,9.75); if x*x+z*z>9.7*9.7 { continue }; f(F3(x,h(x,z),z),normalOf(h,x,z),&rn) } }
func rocksOn(_ seed:UInt64,_ tries:Int,_ h:(Float,Float)->Float,_ ok:(F3,F3)->Float){ scatter(seed,tries,h){p,n,rn in if rn.f()>ok(p,n) { return }; var s=0.015+0.10*pow(rn.f(),4); if rn.f()<0.05 { s=rn.r(0.12,0.27) }; put(blobs[Int(rn.f()*5.99)],.rock,xf(p+n*s*0.15,rq(rn.f()*6.28,F3(rn.r(-1,1),rn.r(-1,1),rn.r(-1,1)+0.01)),F3(s*rn.r(0.8,1.4),s*rn.r(0.6,1),s*rn.r(0.8,1.4))),rn.f()) } }
func grassOn(_ seed:UInt64,_ tries:Int,_ h:(Float,Float)->Float,_ flowers:Float,_ ok:(F3,F3)->Float){ scatter(seed,tries,h){p,n,rn in if rn.f()>ok(p,n) { return }; let s=rn.r(0.035,0.085); let fl=fbm(F3(p.x*1.2,99,p.z*1.2),2)>flowers; put(tufts[fl ? 3+Int(rn.f()*1.99):Int(rn.f()*2.99)],.grass,xf(p-n*0.004,aimUp(n+F3(0,1,0))*ry(rn.f()*6.28),F3(s,s*rn.r(0.7,1.3),s)),(fl ? 1:0)+rn.f()*0.999) } }
func palmMesh(_ seed:UInt64)->(Mesh,Mesh){ var rn=Rand(seed); var t=Mesh(),l=Mesh(); let bend=F3(rn.r(-0.3,0.3),0,rn.r(-0.3,0.3)); func c(_ s:Float)->F3 { F3(0,s,0)+bend*s*s }; for k in 0..<22 { let a=Float(k)/22,b=Float(k+1)/22; t.cyl(c(a),c(b),0.034-0.014*a,0.030-0.014*a,8,false) }
  let top=c(1); for k in 0..<17 { let a=Float(k)*2.399; let el=rn.r(-0.25,0.95); let d=F3(cos(a),0,sin(a)); let L=rn.r(0.40,0.56); func fr(_ s:Float)->F3 { top+d*(L*s*(1-0.15*s))+F3(0,1,0)*(L*(el*s-(0.75+el*0.5)*s*s)) }; for i in 0..<10 { l.cyl(fr(Float(i)/10),fr(Float(i+1)/10),0.006-0.0005*Float(i),0.0055-0.0005*Float(i),4,false) }
    let sd=F3(-d.z,0,d.x); for i in 0..<34 { let s=0.12+0.88*Float(i)/34; let p=fr(s); let tn=normalize(fr(min(1,s+0.05))-fr(s-0.05)); let ll=0.17*sin(min(1,s*1.15+0.12)*Float.pi*0.92)+0.02; for g:Float in [-1,1] { let dd=normalize(sd*g*0.9+tn*0.55+F3(0,rn.r(-0.55,-0.1),0)); let w=tn*0.0085; let n0=cross(dd,tn); let n=normalize(n0.y<0 ? -n0:n0); let x=l.add(p-w,n,SIMD2(0.6,0)),y=l.add(p+w,n,SIMD2(0.6,0)),z=l.add(p+dd*ll,n,SIMD2(1,0)); l.i += [x,y,z] } } }; return (t,l) }
// ===== THE WINTER STATION =====
cfg.title="THE WINTER STATION"; WL=0.62
cfg.sun=F3(-0.85,0.36,0.52); cfg.sunCol=F3(1,0.66,0.44)*5.2; cfg.moon=F3(0.62,0.70,-0.62); cfg.moonCol=F3(0.36,0.52,1)*1.1
cfg.yF=2.0; cfg.yB=2.0; cfg.dF=36; cfg.dB=29; cfg.elB=0.115; cfg.knDay=0.22
let VC=SIMD2<Float>(0,1.05), VR:Float=2.95, VD:Float=4.6 // vault: springline centre, radius, depth
func track(_ x:Float,_ z:Float)->Float { abs(x) }
let A:[Float]={ var a=field{x,z in let wx=x+(fbm(F3(x*0.35,1,z*0.35),3)-0.5)*1.8,wz=z+(fbm(F3(x*0.35,9,z*0.35),3)-0.5)*1.8
  let r=length(SIMD2(wx/1.35,(wz+0.2)/1.0)); var h=0.92+0.35*fbm(F3(x*0.5,3,z*0.5),4); let m=pow(max(0,1-sqrt(r*r+0.30)/5.6),0.95)*7.9; h+=m*(0.70+0.5*ridged(F3(x*0.35+2,4,z*0.35),6)); let p2=pow(max(0,1-sqrt(length_squared(SIMD2(wx-5.4,wz+0.6))+0.22)/3.4),1.2)*3.3, p3=pow(max(0,1-sqrt(length_squared(SIMD2(wx+5.6,wz+0.9))+0.22)/3.2),1.2)*2.7; h+=(p2+p3)*(0.6+0.6*ridged(F3(x*0.5,14,z*0.5),5)); return h }
  erode(&a,220000); return a }()
let C1=F3(0,0,6.3)
// village green: flatten the front, with a frozen pond
let AF=field{x,z in var h=samp(A,x,z); let fl=0.98+0.22*fbm(F3(x*0.5,33,z*0.5),3)+0.10*sst(6,3.4,z); h=mixf(h,fl,sst(2.9,4.1,z+0.12*abs(x))); let e=ell(x,z,2.0,7.0,2.1,1.25)+(fbm(F3(x*0.9,21,z*0.9),4)-0.5)*0.4; return mixf(h,min(h,e<1 ? WL-0.3*sst(1,0.5,e):WL+0.03+0.35*(e-1)),sst(1.6,1,e)) }
func hA(_ x:Float,_ z:Float)->Float { samp(AF,x,z) }
let RY:Float=1.0 // rail bed level
let B=field{x,z in var h=1.0+0.45*fbm(F3(x*0.6,51,z*0.6),4)+1.3*sst(3.4,7.5,abs(x)); h=mixf(h,samp(AF,x,z),sst(5.6,8.0,abs(x))*sst(-6.5,-2.6,z)); return mixf(h,RY-0.10,sst(3.6,2.9,abs(x))) }
func hB(_ x:Float,_ z:Float)->Float { samp(B,x,z) }
func inV(_ x:Float,_ y:Float,_ k:Float)->Bool { let q=SIMD2(x,y)-VC; return y<VC.y ? abs(x)<VR*k:length(q)<VR*k }
func W(_ x:Float,_ y:Float)->Float { let q=SIMD2(x,y)-VC; let r=(y<VC.y ? abs(x):length(q))/VR; let calm=sst(1.10,1.5,r); let st=ridged(F3(x*0.5,y*1.9,71),5); return -2.3+0.13*max(0,y-2)+calm*((fbm(F3(x*0.55,y*0.55,61),4)-0.5)*1.5+(st-0.4)*0.6+(fbm(F3(x*3.1,y*4.2,81),4)-0.5)*0.35) }
put(reg(terrainMesh(hA){p in p.z>W(p.x,p.y)-0.03 && p.z > -5}),.terrain)
put(reg(terrainMesh(hB){p in p.z<W(p.x,p.y)+0.25}),.terrain)
put(reg(wallMesh(W,hA,9.5){x,y in inV(x,y,1.06)}),.wall)
let isF={(x:Float,z:Float)->Bool in z>W(x,1.4)}
let hh={(x:Float,z:Float)->Float in isF(x,z) ? hA(x,z):hB(x,z)}
put(reg(skirtMesh(hh)),.skirt)
put(reg(waterMesh(hA)),.water)
// ---- vault ----
let z0:Float = -2.42, z1=z0+VD
let cream=F3(0.72,0.62,0.46),brass=F3(0.92,0.64,0.28),green=F3(0.035,0.12,0.085)
do { var v=Mesh(); func vp(_ s:Float,_ r:Float,_ z:Float)->F3 { // s 0..1 along the arch
    let L=VC.y-RY+Float.pi*VR/2; _=L; let a=Float.pi*(1-s); return F3(VC.x+cos(a)*r,VC.y+sin(a)*r,z) }
  v.grid(360,60,{i,j in vp(Float(i)/360,VR,mixf(z0,z1,Float(j)/60))},aux:{i,j in SIMD2(Float(j)/60*18,Float(i)/360*72)},face:{p in F3(0,VC.y,p.z)-p}); for g:Float in [-1,1] { v.quad(F3(g*VR,RY-0.2,z0),F3(g*VR,RY-0.2,z1),F3(g*VR,VC.y,z1),F3(g*VR,VC.y,z0),F3(-g,0,0)) }; put(reg(v),.brick,matrix_identity_float4x4,0,F3(0.66,0.55,0.38))
  var ribs=Mesh(),gold=Mesh(); for k in 0..<7 { let z=mixf(z0+0.25,z1-0.2,Float(k)/6); ribs.grid(240,16,{i,j in let t=Float(j)/16*2*Float.pi; return vp(Float(i)/240,VR-0.05+0.085*cos(t),z+0.085*sin(t))},face:{p in let q=normalize(F3(p.x,p.y-VC.y,0)); return p-(F3(0,VC.y,z)+q*(VR-0.05))}); for g:Float in [-1,1] { ribs.box(F3(g*(VR-0.07),RY+0.03,z),F3(0.11,0.20,0.12)) }; for i in 0..<13 { let p=vp((Float(i)+0.5)/13,VR-0.145,z); gold.ball(p,F3(repeating:0.022),7) } }
  for s in [0.18,0.5,0.82] as [Float] { let r:Float=VR-0.03; ribs.cyl(vp(s,r,z0),vp(s,r,z1),0.05,0.05,10) }
  put(reg(ribs),.paint,matrix_identity_float4x4,0.35,green); put(reg(gold),.metal,matrix_identity_float4x4,0.2,brass)
  // stone portal with voussoirs and a brass clock
  var po=Mesh(); for k in 0..<33 { let s0=Float(k)/33+0.0015,s1=Float(k+1)/33-0.0015; let key=k==16; let ro=VR*(key ? 1.20:(k%2==0 ? 1.135:1.115)); let zf=z0-(key ? 0.20:(k%2==0 ? 0.12:0.09)); func q(_ s:Float,_ r:Float,_ z:Float)->F3 { let a=Float.pi*(1-s); return F3(cos(a)*r,VC.y+sin(a)*r,z) }; let m=4; for i in 0..<m { let a=mixf(s0,s1,Float(i)/Float(m)),b=mixf(s0,s1,Float(i+1)/Float(m)); po.quad(q(a,VR*0.985,zf),q(b,VR*0.985,zf),q(b,ro,zf),q(a,ro,zf),F3(0,0,-1)); po.quad(q(a,ro,zf),q(b,ro,zf),q(b,ro,z0+0.5),q(a,ro,z0+0.5),normalize(q(a,1,0)-F3(0,VC.y,0))); po.quad(q(a,VR*0.985,zf),q(b,VR*0.985,zf),q(b,VR*0.985,z0+0.1),q(a,VR*0.985,z0+0.1),-normalize(q(a,1,0)-F3(0,VC.y,0))) }; for s in [s0,s1] { po.quad(q(s,VR*0.985,zf),q(s,ro,zf),q(s,ro,z0+0.3),q(s,VR*0.985,z0+0.3)) } }
  for g:Float in [-1,1] { for k in 0..<2 { po.box(F3(g*VR*1.06,RY-0.1+Float(k)*0.16-0.05,z0+0.05),F3(0.24-Float(k)*0.03,0.085,0.19)) } }; put(reg(po),.stone)
  // back wall: great arched window onto a dark tunnel, plus clock
  var bw=Mesh(); bw.grid(200,60,{i,j in let a=Float.pi*Float(i)/200; let r=VR*Float(j)/60; return F3(cos(a)*r,VC.y+sin(a)*r,z1)},aux:{i,j in let a=Float.pi*Float(i)/200; let r=VR*Float(j)/60; return SIMD2(cos(a)*r*7,sin(a)*r*14)},keep:{p in length(SIMD2(p.x+0.0,(p.y-RY)*0.92))>0.98},face:{_ in F3(0,0,-1)}); put(reg(bw),.brick,matrix_identity_float4x4,0,F3(0.50,0.20,0.13)) }
func clock(_ p:F3,_ r:Float,_ zdir:Float,_ h:Float){ var f=Mesh(),b=Mesh(),d=Mesh(); f.cyl(p,p+F3(0,0,0.03*zdir),r,r,72); b.grid(120,14,{i,j in let a=Float(i)/120*2*Float.pi,t=Float(j)/14*2*Float.pi; let q=r+cos(t)*r*0.09; return p+F3(cos(a)*q,sin(a)*q,sin(t)*r*0.10+0.02*zdir)},face:{q in let u=normalize(F3(q.x-p.x,q.y-p.y,0))*r; return q-(p+u)}); let zz=0.036*zdir; for k in 0..<12 { let a=Float(k)/12*2*Float.pi; d.box(p+F3(cos(a),sin(a),0)*r*0.80+F3(0,0,zz),F3(r*0.085,r*(k%3==0 ? 0.035:0.018),0.003),rq(a,F3(0,0,1))) }; for (l,w,a) in [(0.52,0.040,h*Float.pi/6),(0.76,0.026,h*2*Float.pi)] as [(Float,Float,Float)] { let q=rq(-a,F3(0,0,1)); let dd=q.act(F3(0,1,0)); d.box(p+dd*r*l*0.45+F3(0,0,zz*1.2),F3(r*w,r*l*0.55,0.003),q) }
  put(reg(f),.emit,matrix_identity_float4x4,0.85,F3(1,0.80,0.50)); put(reg(b),.metal,matrix_identity_float4x4,0.2,brass); put(reg(d),.paint,matrix_identity_float4x4,0.5,F3(0.02,0.015,0.012)) }
clock(F3(0,2.56,z1-0.02),0.43,-1,-1.92)
// ---- platforms, tracks ----
do { var p=Mesh(),e=Mesh(); for g:Float in [-1,1] { p.box(F3(g*2.02,RY+0.06,(z0+z1)/2-0.35),F3(0.92,0.16,VD/2+0.35)); e.box(F3(g*1.13,RY+0.222,(z0+z1)/2-0.35),F3(0.045,0.004,VD/2+0.35)) }; put(reg(p),.stone); put(reg(e),.paint,matrix_identity_float4x4,0.6,F3(0.75,0.55,0.12))
  var r=Mesh(),s=Mesh(); for g:Float in [-1,1] { r.box(F3(g*0.36,RY+0.02,-3.7),F3(0.016,0.028,6.1)); r.box(F3(g*0.36,RY+0.044,-3.7),F3(0.024,0.007,6.1)) }; var z:Float = -9.85; while z<2.3 { s.box(F3(0,RY-0.03,z),F3(0.58,0.028,0.062)); z+=0.19 }; put(reg(r),.metal,matrix_identity_float4x4,0.18,F3(0.55,0.56,0.60)); put(reg(s),.wood,matrix_identity_float4x4,0.7)
  var rn=Rand(8); for _ in 0..<5200 { let z=rn.r(-9.8,2.2),x=rn.r(-0.85,0.85); if x*x+z*z>97 { continue }; let k=rn.r(0.018,0.036); put(blobs[Int(rn.f()*5.99)],.stone,xs(F3(x,RY-0.075+rn.r(0,0.03),z),rq(rn.f()*6.28,F3(rn.r(-1,1),0.3,rn.r(-1,1))),k)) } }
// ---- steam locomotive, facing -z ----
var train:[(Int,Float)]=[]; var wheels:[(Int,F3,Float)]=[]; var rods:[(Int,F3)]=[]
let SL:Float=0.16 // the train is cut into thin slices so it can vanish inside the dark tunnel
func tpart(_ m:Mesh,_ ma:M,_ s:Float,_ c:F3){ typealias V=[Float]; var bins:[Int:Mesh]=[:]
  func vert(_ k:UInt32)->V { Array(m.v[Int(k)*8..<Int(k)*8+8]) }
  func clip(_ p:[V],_ z:Float,_ keepAbove:Bool)->[V] { var o:[V]=[]; for i in 0..<p.count { let a=p[i],b=p[(i+1)%p.count]; let da=keepAbove ? a[2]-z:z-a[2]; let db=keepAbove ? b[2]-z:z-b[2]; if da>=0 { o.append(a) }; if (da>0 && db<0)||(da<0 && db>0) { let t=da/(da-db); var q=V(repeating:0,count:8); for k in 0..<8 { q[k]=a[k]+(b[k]-a[k])*t }; o.append(q) } }; return o }
  for t in stride(from:0,to:m.i.count,by:3) { let p=[vert(m.i[t]),vert(m.i[t+1]),vert(m.i[t+2])]; let lo=min(p[0][2],min(p[1][2],p[2][2])),hi=max(p[0][2],max(p[1][2],p[2][2])); let b0=Int(floor(lo/SL)); let b1=max(b0,Int(ceil(hi/SL))-1)
    for b in b0...b1 { var q=p; if b1>b0 { q=clip(clip(p,Float(b)*SL,true),Float(b+1)*SL,false) }; if q.count<3 { continue }; var me=bins[b] ?? Mesh(); bins[b]=nil; let n=UInt32(me.v.count/8); for v in q { me.v += v }; for k in 1..<(q.count-1) { me.i += [n,n+UInt32(k),n+UInt32(k+1)] }; bins[b]=me } }
  for (b,me) in bins.sorted(by:{$0.key<$1.key}) { train.append((put(reg(me),ma,matrix_identity_float4x4,s,c),Float(b+1)*SL)) } }
let engineRed=F3(0.36,0.030,0.028), black=F3(0.022,0.024,0.028)
do { var b=Mesh(),k=Mesh(),g=Mesh(),e=Mesh(),red=Mesh()
  b.cyl(F3(0,0.60,-1.35),F3(0,0.60,0.35),0.29,0.29,56); for z in [-1.0,-0.62,-0.22,0.2] as [Float] { g.cyl(F3(0,0.60,z-0.018),F3(0,0.60,z+0.018),0.296,0.296,56) }
  k.cyl(F3(0,0.60,-1.58),F3(0,0.60,-1.35),0.30,0.30,56); k.cyl(F3(0,0.60,-1.60),F3(0,0.60,-1.58),0.24,0.27,48); g.cyl(F3(0,0.60,-1.625),F3(0,0.60,-1.60),0.05,0.06,20); for i in 0..<12 { let a=Float(i)/12*2*Float.pi; g.ball(F3(cos(a)*0.265,0.60+sin(a)*0.265,-1.585),F3(repeating:0.012),6) }
  k.cyl(F3(0,0.86,-1.42),F3(0,1.20,-1.42),0.085,0.075,28); k.cyl(F3(0,1.18,-1.42),F3(0,1.28,-1.42),0.085,0.125,28); g.cyl(F3(0,1.275,-1.42),F3(0,1.30,-1.42),0.128,0.128,28); g.cyl(F3(0,0.86,-0.78),F3(0,1.02,-0.78),0.10,0.095,28); g.ball(F3(0,1.02,-0.78),F3(0.095,0.075,0.095),16); b.cyl(F3(0,0.86,-0.30),F3(0,0.99,-0.30),0.12,0.115,28); b.ball(F3(0,0.99,-0.30),F3(0.115,0.07,0.115),16); g.cyl(F3(0.0,0.88,0.10),F3(0,1.06,0.10),0.02,0.026,12)
  // headlamp, buffers, cowcatcher
  k.cyl(F3(0,1.0,-1.62),F3(0,1.0,-1.44),0.085,0.085,24); g.cyl(F3(0,1.0,-1.635),F3(0,1.0,-1.615),0.092,0.092,24); e.cyl(F3(0,1.0,-1.645),F3(0,1.0,-1.637),0.075,0.075,24); red.box(F3(0,0.27,-1.62),F3(0.42,0.06,0.03)); for s:Float in [-1,1] { k.cyl(F3(s*0.30,0.27,-1.65),F3(s*0.30,0.27,-1.76),0.035,0.03,14); g.cyl(F3(s*0.30,0.27,-1.76),F3(s*0.30,0.27,-1.78),0.062,0.062,20); e.ball(F3(s*0.34,0.40,-1.635),F3(0.026,0.026,0.018),10) }; for i in -6...6 { red.cyl(F3(Float(i)*0.06,0.215,-1.64),F3(Float(i)*0.035,0.055,-1.85+0.02*abs(Float(i))),0.012,0.012,6) }
  // running boards, cab, tender
  for s:Float in [-1,1] { k.box(F3(s*0.37,0.43,-0.62),F3(0.09,0.012,1.02)); red.box(F3(s*0.455,0.41,-0.62),F3(0.008,0.030,1.02)); k.cyl(F3(s*0.40,0.27,-1.38),F3(s*0.40,0.27,-1.02),0.085,0.085,24); g.cyl(F3(s*0.40,0.27,-1.40),F3(s*0.40,0.27,-1.38),0.07,0.07,20); g.cyl(F3(s*0.315,0.74,-1.3),F3(s*0.315,0.74,0.32),0.008,0.008,6) }
  b.box(F3(0,0.42,0.62),F3(0.42,0.13,0.29)); for s:Float in [-1,1] { b.box(F3(s*0.41,0.68,0.62),F3(0.012,0.14,0.29)); b.box(F3(s*0.41,1.03,0.62),F3(0.012,0.05,0.29)); for z in [0.35,0.62,0.89] as [Float] { b.box(F3(s*0.41,0.90,z),F3(0.013,0.10,0.022)) } }; b.box(F3(0,0.95,0.34),F3(0.42,0.12,0.012)); k.grid(24,2,{i,j in let a=Float.pi*(0.12+0.76*Float(i)/24); return F3(cos(a)*0.50,0.86+sin(a)*0.30,mixf(0.22,1.02,Float(j)/2))},face:{_ in F3(0,1,0)}); k.box(F3(0,0.24,-0.3),F3(0.22,0.05,1.25))
  b.box(F3(0,0.55,1.52),F3(0.40,0.23,0.48)); k.box(F3(0,0.26,1.52),F3(0.36,0.05,0.50)); g.box(F3(0,0.775,1.52),F3(0.407,0.008,0.487)); var coal=Rand(4); for _ in 0..<130 { k.ball(F3(coal.r(-0.34,0.34),0.79+coal.r(0,0.09),1.52+coal.r(-0.42,0.42)),F3(repeating:coal.r(0.025,0.05)),4) }
  e.box(F3(0,0.62,0.37),F3(0.09,0.06,0.006))
  tpart(b,.paint,0.16,F3(0.030,0.125,0.075)); tpart(k,.paint,0.30,black); tpart(g,.metal,0.13,brass); tpart(red,.paint,0.3,engineRed); tpart(e,.emit,16,F3(1,0.80,0.50))
  func wheel(_ r:Float,_ sp:Int)->Int { var w=Mesh(); for (rr,t) in [(r,Float(0.018))] { w.grid(64,8,{i,j in let a=Float(i)/64*2*Float.pi,u=Float(j)/8*2*Float.pi; return F3(sin(u)*0.024,cos(a)*(rr-t+cos(u)*t),sin(a)*(rr-t+cos(u)*t))},face:{p in let q=normalize(F3(0,p.y,p.z)); return p-q*(rr-t)}) }; for k in 0..<sp { let a=Float(k)/Float(sp)*2*Float.pi; w.cyl(.zero,F3(0,cos(a),sin(a))*(r-0.02),0.013,0.010,6,false) }; w.cyl(F3(-0.03,0,0),F3(0.03,0,0),0.04,0.04,16); w.cyl(F3(-0.03,0.09*r/0.22,0),F3(0.045,0.09*r/0.22,0),0.018,0.018,10); w.ball(F3(0,-0.12*r/0.22,0),F3(0.018,0.05,0.085)*(r/0.22),8); return reg(w) }
  let big=wheel(0.22,12),sm=wheel(0.12,8); for s:Float in [-1,1] { for z in [-0.72,-0.24,0.24] as [Float] { wheels.append((put(big,.paint,matrix_identity_float4x4,0.3,engineRed),F3(s*0.36,0.225,z),0.22)) }; for z in [-1.42,-1.12,1.20,1.52,1.84] as [Float] { wheels.append((put(sm,.paint,matrix_identity_float4x4,0.3,engineRed),F3(s*0.36,0.125,z),0.12)) }
    var rd=Mesh(); rd.box(F3(0,0,-0.24),F3(0.010,0.024,0.52)); for z in [-0.72,-0.24,0.24] as [Float] { rd.cyl(F3(-0.018,0,z),F3(0.018,0,z),0.034,0.034,14) }; rods.append((put(reg(rd),.metal,matrix_identity_float4x4,0.16,F3(0.78,0.78,0.80)),F3(s*0.415,0.225,0))) }
  // two carriages
  for c in 0..<2 { let o=2.18+Float(c)*2.05; var cb=Mesh(),cr=Mesh(),cw=Mesh(),cg=Mesh(); cb.box(F3(0,0.42,o+0.9),F3(0.42,0.15,0.94)); cr.box(F3(0,0.62,o+0.9),F3(0.424,0.012,0.944)); cb.box(F3(0,0.90,o+0.9),F3(0.42,0.045,0.94)); for s:Float in [-1,1] { for k in 0..<8 { cb.box(F3(s*0.41,0.74,o+0.0+Float(k)*0.257),F3(0.012,0.13,0.03)) }; cw.box(F3(s*0.40,0.74,o+0.9),F3(0.004,0.12,0.92)) }; cb.box(F3(0,0.74,o-0.035),F3(0.42,0.13,0.008)); cb.box(F3(0,0.74,o+1.835),F3(0.42,0.13,0.008)); cg.grid(30,2,{i,j in let a=Float.pi*Float(i)/30; return F3(cos(a)*0.45,0.93+sin(a)*0.15,mixf(o-0.07,o+1.87,Float(j)/2))},face:{_ in F3(0,1,0)}); cg.box(F3(0,0.24,o+0.9),F3(0.3,0.045,0.9)); for (ze,nz) in [(o-0.04,Float(-1)),(o+1.84,Float(1))] { for i in 0..<24 { let a0=Float.pi*Float(i)/24,a1=Float.pi*Float(i+1)/24; cb.tri(F3(0,0.92,ze),F3(cos(a0)*0.44,0.92+sin(a0)*0.155,ze),F3(cos(a1)*0.44,0.92+sin(a1)*0.155,ze),F3(0,0,nz)) } }; tpart(cb,.paint,0.22,F3(0.32,0.035,0.04)); tpart(cr,.metal,0.2,brass); tpart(cw,.emit,3.0,F3(1,0.62,0.28)); tpart(cg,.paint,0.5,F3(0.10,0.09,0.085)); for s:Float in [-1,1] { for z in [0.2,0.48,1.32,1.60] as [Float] { wheels.append((put(sm,.paint,matrix_identity_float4x4,0.3,black),F3(s*0.36,0.125,o+z),0.12)) } } } }
let TS:Float=1.22
// steam: soft puffs drifting up from the chimney
struct Puff { var ph:Float; var x:Float; var z:Float; var s:Float }
cfg.animate={u in // the train eases out of the tunnel, waits, and slips back before the loop closes
  let a=sst(0.24,0.47,u)-sst(0.66,0.90,u); let z=mixf(4.95,-3.15,a); let base=F3(0,RY+0.052,z)
  let hid={(q:Float)->Bool in z+q*TS>2.72}; for (i,e) in train { items[i].m=xs(base,ry(0),hid(e) ? 0.0001:TS) }
  let rot={(r:Float)->Float in -(z-4.95)/(r*TS)}
  for (i,p,r) in wheels { items[i].m=xs(base+p*TS,rq(-rot(r),F3(1,0,0)),hid(p.z+r) ? 0.0001:TS) }
  for (i,p) in rods { let w = -rot(0.22); items[i].m=xs(base+(p+F3(0,cos(w)*0.09,sin(w)*0.09))*TS,ry(0),hid(0.3) ? 0.0001:TS) } }
// ---- station life ----
do { var post=Mesh(); post.cyl(F3(0,0,0),F3(0,0.95,0),0.020,0.013,10); post.cyl(F3(0,0,0),F3(0,0.10,0),0.045,0.03,12); post.cyl(F3(0,1.11,0),F3(0,1.17,0),0.062,0.012,12); post.cyl(F3(0,0.95,0),F3(0,0.975,0),0.045,0.05,12); let pi=reg(post); var gl=Mesh(); gl.ball(F3(0,1.04,0),F3(0.055,0.068,0.055),14); let gi=reg(gl)
  for g:Float in [-1,1] { for z in [-3.0,-1.5,0.0,1.4] as [Float] { let p=F3(g*1.42,RY+0.22,z); put(pi,.paint,xs(p,ry(0),1),0.35,green); put(gi,.emit,xs(p,ry(0),1),10,F3(1,0.66,0.30)); lights.append((p+F3(0,1.04,0),0.075,F3(1,0.65,0.32)*0.2,F3(1,0.62,0.29)*0.95)) } }
  // chandeliers
  for z in [-1.2,0.6] as [Float] { var c=Mesh(),l=Mesh(); let p=F3(0,3.70,z); c.cyl(p,F3(0,VC.y+VR,z),0.010,0.010,6); c.grid(80,8,{i,j in let a=Float(i)/80*2*Float.pi,t=Float(j)/8*2*Float.pi; let r=0.42+cos(t)*0.018; return p+F3(cos(a)*r,sin(t)*0.018-0.12,sin(a)*r)},face:{q in let u=normalize(F3(q.x-p.x,0,q.z-p.z))*0.42; return q-(p+u+F3(0,-0.12,0))}); c.ball(p,F3(0.05,0.07,0.05),12); for k in 0..<12 { let a=Float(k)/12*2*Float.pi; let q=p+F3(cos(a)*0.42,-0.12,sin(a)*0.42); if k%2==0 { c.cyl(p,q,0.007,0.007,5) }; l.ball(q+F3(0,0.055,0),F3(0.026,0.038,0.026),8) }; put(reg(c),.metal,matrix_identity_float4x4,0.2,brass); put(reg(l),.emit,matrix_identity_float4x4,13,F3(1,0.70,0.36)); lights.append((p+F3(0,-0.25,0),0.25,F3(1,0.7,0.4)*0.6,F3(1,0.66,0.34)*4.2)) }
  // benches, trunks, travellers
  var bn=Mesh(); bn.box(F3(0,0.10,0),F3(0.045,0.010,0.21)); bn.box(F3(0.05,0.17,0),F3(0.008,0.05,0.21)); for z:Float in [-0.17,0.17] { bn.box(F3(0,0.05,z),F3(0.04,0.05,0.010)) }; let bi=reg(bn); for g:Float in [-1,1] { for z in [-2.2,-0.7,0.8] as [Float] { put(bi,.wood,xs(F3(g*2.62,RY+0.22,z),ry(g>0 ? 0:Float.pi),1.3),1.2) } }
  var rn=Rand(64); let tb=reg({ var m=Mesh(); m.box(F3(0,0.5,0),F3(0.5,0.5,0.35)); return m }()); let ts=reg({ var m=Mesh(); for x:Float in [-0.28,0.28] { m.box(F3(x,0.5,0),F3(0.05,0.515,0.365)) }; return m }()); for (x,z,n) in [(-1.75,-2.6,3),(-1.95,-0.4,2),(1.9,-1.9,3),(1.65,0.6,2),(-2.3,-3.3,2)] as [(Float,Float,Int)] { var y=RY+0.22; for k in 0..<n { let s=rn.r(0.12,0.17)-Float(k)*0.02; let m=xs(F3(x+rn.r(-0.02,0.02),y,z),ry(rn.f()*3),s); put(tb,.paint,m,0.55,[F3(0.22,0.10,0.045),F3(0.10,0.13,0.10),F3(0.30,0.055,0.04)][Int(rn.f()*2.99)]); put(ts,.metal,m,0.3,brass); y+=s } }
  func person(_ p:F3,_ a:Float,_ s:Float,_ c:F3,_ hat:Bool){ var ct=Mesh(),sk=Mesh(),dk=Mesh(); ct.cyl(F3(0,0.05,0),F3(0,0.165,0),0.040,0.022,14); ct.ball(F3(0,0.163,0),F3(0.025,0.017,0.029),10); for g:Float in [-1,1] { ct.cyl(F3(0,0.160,g*0.024),F3(0.012,0.095,g*0.040),0.010,0.008,7) }; sk.ball(F3(0.002,0.198,0),F3(0.0165,0.019,0.0155),10); dk.cyl(F3(0,0,-0.014),F3(0,0.06,-0.014),0.012,0.012,8); dk.cyl(F3(0,0,0.014),F3(0,0.06,0.014),0.012,0.012,8); if hat { dk.cyl(F3(0,0.206,0),F3(0,0.210,0),0.028,0.028,16); dk.cyl(F3(0,0.208,0),F3(0,0.238,0),0.017,0.016,14) } else { dk.ball(F3(-0.003,0.204,0),F3(0.0185,0.019,0.0175),10) }; let m=xs(p,ry(a),s); put(reg(ct),.paint,m,0.8,c); put(reg(sk),.cloth,m,2); put(reg(dk),.cloth,m,0) }
  let cols=[F3(0.05,0.09,0.20),F3(0.20,0.10,0.05),F3(0.04,0.13,0.09),F3(0.33,0.26,0.16),F3(0.16,0.04,0.12),F3(0.10,0.10,0.11)]
  for k in 0..<22 { let g:Float=k%2==0 ? -1:1; person(F3(g*rn.r(1.32,2.45),RY+0.22,rn.r(-3.6,1.6)),rn.f()*6.28,rn.r(1.5,1.75),cols[k%6],rn.f()<0.55) }
  explorer(F3(-1.38,RY+0.222,-3.55),ry(0.4),1.75,1,0.55)
  // village folk on the ice and by the tree
  for (x,z) in [(1.5,6.8),(2.5,7.2),(2.9,6.7),(1.1,7.3)] as [(Float,Float)] { person(F3(x,WL+0.01,z),rn.f()*6.28,1.3,cols[Int(rn.f()*5.99)],false) }; for (x,z) in [(-1.3,6.0),(-0.4,6.6),(-1.7,6.6),(-0.3,5.6)] as [(Float,Float)] { person(F3(x,hA(x,z),z),rn.f()*6.28,1.3,cols[Int(rn.f()*5.99)],rn.f()<0.5) } }
lights.append((F3(0,2.6,-4.6),0.35,F3(1,0.7,0.4)*0.05,F3(1,0.66,0.34)*2.0))
// ---- village ----
var homes:[F3]=[]; for (x,z,q,s) in [(-4.3,5.2,0.75,1.15),(-2.9,4.35,0.30,1.05),(-5.7,6.2,0.95,1.0),(-3.7,7.1,1.35,0.95),(1.3,4.35,-0.15,1.05),(3.1,4.7,-0.45,1.10),(4.9,5.3,-0.85,1.0),(6.1,6.1,-1.0,0.95),(-6.9,4.3,0.85,0.95),(6.9,4.2,-0.8,0.95)] as [(Float,Float,Float,Float)] { let p=F3(x,hA(x,z),z); cabin(p,ry(q),s); homes.append(p) }
do { // chapel
  let c=F3(-0.65,hA(-0.65,4.35),4.35); homes.append(c); var w=Mesh(),r=Mesh(),g=Mesh(),k=Mesh(); w.box(F3(0,0.30,-0.15),F3(0.26,0.34,0.42)); w.box(F3(0,0.55,0.36),F3(0.15,0.62,0.15)); for s:Float in [-1,1] { r.quad(F3(s*0.31,0.60,-0.60),F3(s*0.31,0.60,0.30),F3(0,0.98,0.30),F3(0,0.98,-0.60),normalize(F3(s*0.38,0.31,0))) }; w.tri(F3(-0.26,0.62,-0.57),F3(0.26,0.62,-0.57),F3(0,0.95,-0.57)); let q=[F3(-0.19,1.16,0.17),F3(0.19,1.16,0.17),F3(0.19,1.16,0.55),F3(-0.19,1.16,0.55)]; for i in 0..<4 { let a=q[i],b=q[(i+1)%4],t=F3(0,1.98,0.36); var n=normalize(cross(b-a,t-a)); if n.y<0 { n = -n }; r.tri(a,b,t,n) }; k.cyl(F3(0,1.96,0.36),F3(0,2.14,0.36),0.008,0.008,6); k.box(F3(0,2.08,0.36),F3(0.04,0.007,0.007)); g.box(F3(0,0.62,0.512),F3(0.045,0.10,0.004)); g.cyl(F3(0,0.90,0.508),F3(0,0.90,0.514),0.06,0.06,24); for s:Float in [-1,1] { for z in [-0.40,-0.14,0.1] as [Float] { g.box(F3(s*0.262,0.34,z),F3(0.004,0.12,0.042)) } }; k.box(F3(0,0.16,0.512),F3(0.055,0.13,0.004)); let m=xs(c,ry(0.05),1.15); put(reg(w),.paint,m,0.8,F3(0.62,0.56,0.47)); put(reg(r),.roof,m); put(reg(g),.emit,m,7,F3(1,0.60,0.26)); put(reg(k),.paint,m,0.5,F3(0.07,0.045,0.03)); lights.append((c+F3(0,0.7,0.75),0.06,F3(1,0.6,0.3)*0.05,F3(1,0.55,0.24)*0.5)) }
do { // decorated tree on the green, street lamps, strings of lights
  let c=F3(-1.0,hA(-1.0,6.2),6.2); let m=xs(c,ry(0),1.75); put(trees[1].0,.bark,m); put(trees[1].1,.needle,m,0.3); var rn=Rand(25); let bulb=reg({ var b=Mesh(); b.ball(.zero,F3(repeating:1),6); return b }()); let cc=[F3(1,0.75,0.32),F3(1,0.16,0.10),F3(0.22,0.55,1),F3(0.25,0.95,0.35)]; for k in 0..<150 { let t=Float(k)/150; let a=t*11*2*Float.pi; let r=(0.24*pow(1-t,0.85)+0.012)*1.75; put(bulb,.emit,xs(c+F3(cos(a)*r,(0.12+0.86*t)*1.75-0.05*r,sin(a)*r),ry(0),0.013),k%3==0 ? 14:9,cc[k%3==0 ? 0:Int(rn.f()*3.99)]) }; put(bulb,.emit,xs(c+F3(0,1.80,0),ry(0),0.045),16,F3(1,0.80,0.36)); lights.append((c+F3(0.0,0.9,0.75),0.15,F3(1,0.7,0.4)*0.1,F3(1,0.62,0.32)*1.1))
  for (x,z) in [(-2.2,5.6),(0.4,5.5),(-2.4,7.4),(0.2,7.5),(2.1,5.45),(4.0,6.3)] as [(Float,Float)] { let p=F3(x,hA(x,z),z); let s:Float=0.68; let pm=reg({ var q=Mesh(); q.cyl(.zero,F3(0,0.95,0),0.020,0.013,8); q.cyl(F3(0,1.11,0),F3(0,1.17,0),0.062,0.012,10); return q }()); put(pm,.paint,xs(p,ry(0),s),0.4,black); put(bulb,.emit,xs(p+F3(0,1.04*s,0),ry(0),0.042),11,F3(1,0.66,0.30)); lights.append((p+F3(0,1.04*s,0),0.05,F3(1,0.6,0.3)*0.04,F3(1,0.58,0.26)*0.42)) }
  // falling snow, looping
  let fl=reg({ var b=Mesh(); b.ball(.zero,F3(repeating:1),3); return b }()); struct Fl { var i:Int; var x:Float; var z:Float; var ph:Float; var n:Float; var s:Float }; var fs:[Fl]=[]; for _ in 0..<2600 { let a=rn.f()*6.28,r=9.6*sqrt(rn.f()); let x=cos(a)*r,z=sin(a)*r; if z < -2.0 && z > -2.6 && abs(x)<3 { continue }; if z>W(x,3) && z<2.4 && abs(x)<3.1 && false { continue }; fs.append(Fl(i:put(fl,.snow,matrix_identity_float4x4),x:x,z:z,ph:rn.f(),n:Float(Int(rn.r(1,3.99))),s:rn.r(0.007,0.015))) }
  let prev=cfg.animate!; cfg.animate={u in prev(u); for f in fs { var t=u*f.n+f.ph; t-=floor(t); let y=mixf(9.5,0.4,t); let p=F3(f.x+0.3*sin(t*9+f.ph*20),y,f.z+0.3*cos(t*7+f.ph*9)); let inside=p.z>z0-0.2 && p.z<z1+0.3 && inV(p.x,p.y,1.15); items[f.i].m=xs(p,ry(0),inside ? 0.0001:f.s) } } }
// ---- forest ----
do { var n=0; var occ:[F3]=[]; scatter(4242,26000,hh){p,nn,rn in let f=isF(p.x,p.z); if p.y<WL+0.1||p.y>6||nn.y<0.55 { return }; if !f && abs(p.x)<3.7 { return }; if f && p.z < -0.6 && abs(p.x)<3.6 { return }; if f && p.z>3.3 && (abs(p.x)<7.2 && p.z<7.9) && rn.f()<0.94 { return }; if f && p.z>7.4 && abs(p.x)<4 { return }; if homes.contains(where:{ length(SIMD2($0.x-p.x,$0.z-p.z))<0.85 }) { return }; if ell(p.x,p.z,2,7,2.1,1.25)<1.25||length(SIMD2(p.x+1,p.z-6.2))<1 { return }; let big=rn.r(0.5,1.15)*(1-sst(3,6,p.y)*0.45); if occ.contains(where:{ let d=$0-F3(p.x,0,p.z); return d.x*d.x+d.z*d.z<pow(($0.y+big)*0.19,2) }) { return }; if rn.f()>sst(0.34,0.6,fbm(F3(p.x*0.7,2,p.z*0.7),3))+0.10 { return }; occ.append(F3(p.x,big,p.z)); let k=Int(rn.f()*4.99); let m=xf(p-F3(0,0.01,0),ry(rn.f()*6.28),F3(big,big,big)); put(trees[k].0,.bark,m); put(trees[k].1,.needle,m,rn.f()); n+=1 }; print("trees",n) }
rocksOn(36,16000,hh){p,n in (!isF(p.x,p.z) && abs(p.x)<3) ? 0:(n.y<0.6 ? 0.08:0.012)}
plinth()
cfg.shot={s in (mixf(172,186,s),mixf(1.7,3.2,s),mix(F3(0,2.2,-2.4),F3(-0.3,1.75,-3.2),t:s))}
print("geometry",Date().timeIntervalSince(t0),"s; meshes",meshes.count,"instances",items.count,"tris",meshes.reduce(0){$0+$1.i.count/3})

// ---------- Metal ----------
let dev=MTLCreateSystemDefaultDevice()!; let q=dev.makeCommandQueue()!
let lib=try! dev.makeLibrary(source:String(contentsOfFile:args["shader"] ?? "shader.metal",encoding:.utf8),options:nil)
func pso(_ n:String)->MTLComputePipelineState { try! dev.makeComputePipelineState(function:lib.makeFunction(name:n)!) }
let pT=pso("trace"),pP=pso("prep"),pA=pso("atrous"),pC=pso("combine"),pF=pso("finish")
struct GI { var vOff:UInt32,iOff:UInt32,mat:UInt32,seed:Float; var n:(Float,Float,Float,Float,Float,Float,Float,Float,Float,Float,Float,Float) }
struct GL { var p:(Float,Float,Float),r:Float; var d:(Float,Float,Float),p1:Float; var n:(Float,Float,Float),p2:Float }
var vo:[Int]=[],io:[Int]=[]; var tv=0,ti=0; for m in meshes { vo.append(tv); io.append(ti); tv+=m.count; ti+=m.i.count }
let vb=dev.makeBuffer(length:tv*32,options:.storageModeShared)!, ib=dev.makeBuffer(length:ti*4,options:.storageModeShared)!
for (k,m) in meshes.enumerated() { m.v.withUnsafeBytes{ memcpy(vb.contents()+vo[k]*32,$0.baseAddress!,$0.count) }; m.i.withUnsafeBytes{ memcpy(ib.contents()+io[k]*4,$0.baseAddress!,$0.count) } }
func build(_ d:MTLAccelerationStructureDescriptor)->MTLAccelerationStructure { let s=dev.accelerationStructureSizes(descriptor:d); let a=dev.makeAccelerationStructure(size:s.accelerationStructureSize)!; let sc=dev.makeBuffer(length:max(16,s.buildScratchBufferSize),options:.storageModePrivate)!; let cb=q.makeCommandBuffer()!; let e=cb.makeAccelerationStructureCommandEncoder()!; e.build(accelerationStructure:a,descriptor:d,scratchBuffer:sc,scratchBufferOffset:0); e.endEncoding(); cb.commit(); cb.waitUntilCompleted(); if let er=cb.error { print("AS error",er) }; return a }
var blas:[MTLAccelerationStructure]=[]; for k in 0..<meshes.count { let g=MTLAccelerationStructureTriangleGeometryDescriptor(); g.vertexBuffer=vb; g.vertexBufferOffset=vo[k]*32; g.vertexStride=32; g.vertexFormat = .float3; g.indexBuffer=ib; g.indexBufferOffset=io[k]*4; g.indexType = .uint32; g.triangleCount=meshes[k].i.count/3; g.opaque=true; let d=MTLPrimitiveAccelerationStructureDescriptor(); d.geometryDescriptors=[g]; blas.append(build(d)) }
let mc=meshes.count; meshes=[]
let idb=dev.makeBuffer(length:items.count*MemoryLayout<MTLAccelerationStructureInstanceDescriptor>.stride,options:.storageModeShared)!, gib=dev.makeBuffer(length:items.count*MemoryLayout<GI>.stride,options:.storageModeShared)!
let idp=idb.contents().bindMemory(to:MTLAccelerationStructureInstanceDescriptor.self,capacity:items.count), gip=gib.contents().bindMemory(to:GI.self,capacity:items.count)
func fillInst(){ for (k,it) in items.enumerated() { var d=MTLAccelerationStructureInstanceDescriptor(); let c=it.m.columns; func pk(_ v:SIMD4<Float>)->MTLPackedFloat3 { MTLPackedFloat3Make(v.x,v.y,v.z) }; d.transformationMatrix=MTLPackedFloat4x3(columns:(pk(c.0),pk(c.1),pk(c.2),pk(c.3))); d.mask=0xff; d.options = .opaque; d.accelerationStructureIndex=UInt32(it.mesh); idp[k]=d
  let m3=simd_float3x3(F3(c.0.x,c.0.y,c.0.z),F3(c.1.x,c.1.y,c.1.z),F3(c.2.x,c.2.y,c.2.z)); var n=m3.inverse.transpose; let sc=1/max(1e-9,length(n.columns.1)); n=n*sc; let a=n.columns.0,b=n.columns.1,e=n.columns.2; gip[k]=GI(vOff:UInt32(vo[it.mesh]),iOff:UInt32(io[it.mesh]),mat:it.mat,seed:it.seed,n:(a.x,a.y,a.z,it.col.x,b.x,b.y,b.z,it.col.y,e.x,e.y,e.z,it.col.z)) } }
fillInst()
let td=MTLInstanceAccelerationStructureDescriptor(); td.instancedAccelerationStructures=blas; td.instanceCount=items.count; td.instanceDescriptorBuffer=idb; var tlas=build(td)
let lb=dev.makeBuffer(length:lights.count*48,options:.storageModeShared)!; for (k,l) in lights.enumerated() { lb.contents().bindMemory(to:GL.self,capacity:lights.count)[k]=GL(p:(l.0.x,l.0.y,l.0.z),r:l.1,d:(l.2.x,l.2.y,l.2.z),p1:0,n:(l.3.x,l.3.y,l.3.z),p2:0) }
// plaque lettering
let plaque:MTLTexture={ let w=2048,h=496; var px=[UInt8](repeating:0,count:w*h); let c=CGContext(data:&px,width:w,height:h,bitsPerComponent:8,bytesPerRow:w,space:CGColorSpaceCreateDeviceGray(),bitmapInfo:CGImageAlphaInfo.none.rawValue)!; c.setFillColor(gray:1,alpha:1)
  func line(_ s:String,_ size:CGFloat,_ y:CGFloat,_ kern:CGFloat){ let f=CTFontCreateWithName("Baskerville-SemiBold" as CFString,size,nil); let a=NSAttributedString(string:s,attributes:[NSAttributedString.Key(kCTFontAttributeName as String):f,NSAttributedString.Key(kCTForegroundColorFromContextAttributeName as String):true,NSAttributedString.Key(kCTKernAttributeName as String):kern]); let l=CTLineCreateWithAttributedString(a); let b=CTLineGetTypographicBounds(l,nil,nil,nil)-Double(kern); if b>1830 { line(s,size*CGFloat(1820/b),y+4,kern*0.8); return }; c.textPosition=CGPoint(x:(CGFloat(w)-CGFloat(b))/2,y:y); CTLineDraw(l,c) }
  line(cfg.title,132,235,10); line(cfg.sub,92,95,6); c.setStrokeColor(gray:1,alpha:1); c.setLineWidth(5); c.stroke(CGRect(x:26,y:26,width:w-52,height:h-52))
  for (x,y) in [(60,60),(w-60,60),(60,h-60),(w-60,h-60)] { c.fillEllipse(in:CGRect(x:x-13,y:y-13,width:26,height:26)) }
  let d=MTLTextureDescriptor.texture2DDescriptor(pixelFormat:.r8Unorm,width:w,height:h,mipmapped:false); let t=dev.makeTexture(descriptor:d)!; c.flush(); t.replace(region:MTLRegionMake2D(0,0,w,h),mipmapLevel:0,withBytes:c.data!,bytesPerRow:w); return t }()
let ntex:MTLTexture={ let n=128; var px=[Float](repeating:0,count:n*n*n); px.withUnsafeMutableBufferPointer { b in let u=UncheckedSendable(b); DispatchQueue.concurrentPerform(iterations:n){ z in for y in 0..<n { for x in 0..<n { var s:Float=0,a:Float=0.5; var f=8; for o in 0..<4 { let p=F3(Float(x),Float(y),Float(z))/Float(n)*Float(f); let i=floor(p); var t=p-i; t=t*t*(3-2*t); func g(_ a:Int32,_ b:Int32,_ c:Int32)->Float { let m=Int32(f); return hsh((Int32(i.x)+a)%m,(Int32(i.y)+b)%m &+ Int32(o*100),(Int32(i.z)+c)%m) }
  s+=a*mixf(mixf(mixf(g(0,0,0),g(1,0,0),t.x),mixf(g(0,1,0),g(1,1,0),t.x),t.y),mixf(mixf(g(0,0,1),g(1,0,1),t.x),mixf(g(0,1,1),g(1,1,1),t.x),t.y),t.z); a*=0.5; f*=2 }; u.v[(z*n+y)*n+x]=s/0.9375 } } } }
  let d=MTLTextureDescriptor(); d.textureType = .type3D; d.pixelFormat = .r32Float; d.width=n; d.height=n; d.depth=n; d.usage = .shaderRead; let t=dev.makeTexture(descriptor:d)!; t.replace(region:MTLRegionMake3D(0,0,0,n,n,n),mipmapLevel:0,slice:0,withBytes:px,bytesPerRow:n*4,bytesPerImage:n*n*4); return t }()

struct Uni { var camPos,camR,camU,camF,sunDir,sunCol,moonDir,moonCol:SIMD4<Float>; var w,h,sample,spp,nL,frame:UInt32; var cloudRot:Float; var pad:Float=0 }
struct DU { var w,h:UInt32; var n:Float; var step,first:UInt32 }
struct CU { var w,h:UInt32; var n,kd,kn,expo,seed,pad:Float }
let W0=argI("w",960),H0=argI("h",540),SPP=argI("spp",64),TOT=argI("total",360); let outDir=args["out"] ?? "out"; try! FileManager.default.createDirectory(atPath:outDir,withIntermediateDirectories:true)
let px=W0*H0; func fb()->MTLBuffer { dev.makeBuffer(length:px*16,options:.storageModeShared)! }
let aD=fb(),aN=fb(),aA=fb(),aG=fb(),tA=fb(),tB=fb(),dD=fb(),dN=fb(); let outB=dev.makeBuffer(length:px*4,options:.storageModeShared)!
func tex()->MTLTexture { let d=MTLTextureDescriptor.texture2DDescriptor(pixelFormat:.rgba16Float,width:W0,height:H0,mipmapped:false); d.usage=[.shaderRead,.shaderWrite]; d.storageMode = .private; return dev.makeTexture(descriptor:d)! }
let tC=tex(),tBr=tex(),tb1=tex(),tb2=tex()
func disp(_ cb:MTLCommandBuffer,_ p:MTLComputePipelineState,_ f:(MTLComputeCommandEncoder)->Void){ let e=cb.makeComputeCommandEncoder()!; e.setComputePipelineState(p); f(e); e.dispatchThreads(MTLSize(width:W0,height:H0,depth:1),threadsPerThreadgroup:MTLSize(width:8,height:8,depth:1)); e.endEncoding() }
func save(_ path:String,_ q:Double){ let c=CGContext(data:outB.contents(),width:W0,height:H0,bitsPerComponent:8,bytesPerRow:W0*4,space:CGColorSpace(name:CGColorSpace.sRGB)!,bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue)!; let im=c.makeImage()!; let png=path.hasSuffix("png"); let d=CGImageDestinationCreateWithURL(URL(fileURLWithPath:path) as CFURL,(png ? UTType.png:UTType.jpeg).identifier as CFString,1,nil)!; CGImageDestinationAddImage(d,im,[kCGImageDestinationLossyCompressionQuality:q] as CFDictionary); CGImageDestinationFinalize(d) }
func compose(_ kd:Float,_ kn:Float,_ ex:Float,_ seed:Float,_ path:String){ var cu=CU(w:UInt32(W0),h:UInt32(H0),n:Float(SPP),kd:kd,kn:kn,expo:ex,seed:seed,pad:0); let cb=q.makeCommandBuffer()!
  disp(cb,pC){ $0.setBytes(&cu,length:32,index:0); $0.setBuffer(dD,offset:0,index:1); $0.setBuffer(dN,offset:0,index:2); $0.setBuffer(aA,offset:0,index:3); $0.setTexture(tC,index:0); $0.setTexture(tBr,index:1) }
  let k=Float(H0)/1080; MPSImageGaussianBlur(device:dev,sigma:7*k).encode(commandBuffer:cb,sourceTexture:tBr,destinationTexture:tb1); MPSImageGaussianBlur(device:dev,sigma:38*k).encode(commandBuffer:cb,sourceTexture:tBr,destinationTexture:tb2)
  disp(cb,pF){ $0.setBytes(&cu,length:32,index:0); $0.setTexture(tC,index:0); $0.setTexture(tb1,index:1); $0.setTexture(tb2,index:2); $0.setBuffer(outB,offset:0,index:1) }; cb.commit(); cb.waitUntilCompleted(); save(path,path.hasSuffix("png") ? 1:0.88) }

func nd(_ x:Float,_ y:Float,_ z:Float)->F3 { normalize(F3(x,y,z)) }
let from=argI("from",0),to=argI("to",TOT-1),stepF=argI("step",1); let rings=args["rings"] != nil
let list = args["list"].map{ $0.split(separator:",").map{Int($0)!} } ?? Array(stride(from:from,through:to,by:stepF))
let shot=args["shot"] != nil
for fr in list { autoreleasepool { let t=Date(); let vid=String(format:"%@/f%04d.png",outDir,fr); if args["resume"] != nil && FileManager.default.fileExists(atPath:vid) { return }
  let st=Float(fr)/Float(max(1,TOT-1)); let se=st*st*(3-2*st)*0.5+st*0.5; let sc=shot ? cfg.shot!(se):(0,1,F3.zero)
  if let an=cfg.animate { an(shot ? st*Float(TOT)/360+0.4:Float(fr)/Float(TOT)); fillInst(); tlas=build(td) }
  let th=shot ? sc.0*Float.pi/180:Float(fr)/Float(TOT)*2*Float.pi; let back=0.5-0.5*cos(th); let b2=sst(0.25,1,back)
  let el=mixf(cfg.elF,cfg.elB,b2), dist=mixf(cfg.dF,cfg.dB,b2); let tgt=F3(0,mixf(cfg.yF,cfg.yB,b2),0); let vf=cfg.fov*Float.pi/180
  var zoom=args["zoom"].map{Float($0)!} ?? 1; let dir=F3(sin(th)*cos(el),sin(el),cos(th)*cos(el)); let cp=tgt+dir*dist; var fw=normalize(tgt-cp); var focus=dist-mixf(cfg.foF,cfg.foB,b2)
  if let la=args["look"] { let v=la.split(separator:",").map{Float($0)!}; let l=F3(v[0],v[1],v[2]); fw=normalize(l-cp); focus=length(l-cp)-0.3 }
  if shot { zoom=sc.1; fw=normalize(sc.2-cp); focus=length(sc.2-cp)-0.3 }
  let rt=normalize(cross(fw,F3(0,1,0))),up=cross(rt,fw)
  var u=Uni(camPos:SIMD4(cp,focus),camR:SIMD4(rt,Float(W0)/Float(H0)),camU:SIMD4(up,argF("lens",cfg.lens)),camF:SIMD4(fw,tan(vf/2)/zoom),sunDir:SIMD4(normalize(cfg.sun),cos(0.035)),sunCol:SIMD4(cfg.sunCol,0),moonDir:SIMD4(normalize(cfg.moon),cos(0.05)),moonCol:SIMD4(cfg.moonCol,0),w:UInt32(W0),h:UInt32(H0),sample:0,spp:0,nL:UInt32(lights.count),frame:UInt32(fr),cloudRot:th)
  for b in [aD,aN,aA,aG] { memset(b.contents(),0,b.length) }
  var done=0; let batch=argI("batch",4); while done<SPP { let n=min(batch,SPP-done); u.sample=UInt32(done); u.spp=UInt32(n); let cb=q.makeCommandBuffer()!; disp(cb,pT){ e in e.setBytes(&u,length:MemoryLayout<Uni>.stride,index:0); e.setAccelerationStructure(tlas,bufferIndex:1); for (k,b) in [vb,ib,gib,lb,aD,aN,aA,aG].enumerated() { e.setBuffer(b,offset:0,index:k+2) }; e.setTexture(plaque,index:0); e.setTexture(ntex,index:1); e.useResources(blas,usage:.read) }; cb.commit(); cb.waitUntilCompleted(); if let er=cb.error { print("GPU error",er); exit(1) }; done+=n }
  for (src,dst) in [(aD,dD),(aN,dN)] { var du=DU(w:UInt32(W0),h:UInt32(H0),n:Float(SPP),step:1,first:0); let cb=q.makeCommandBuffer()!; disp(cb,pP){ $0.setBytes(&du,length:20,index:0); $0.setBuffer(src,offset:0,index:1); $0.setBuffer(aA,offset:0,index:2); $0.setBuffer(tA,offset:0,index:3) }
    var a=tA,b=tB; let its=argI("dn",3); for k in 0..<its { du.step=1<<UInt32(k); disp(cb,pA){ $0.setBytes(&du,length:20,index:0); $0.setBuffer(a,offset:0,index:1); $0.setBuffer(aA,offset:0,index:2); $0.setBuffer(aG,offset:0,index:3); $0.setBuffer(b,offset:0,index:4) }; swap(&a,&b) }
    let bl=cb.makeBlitCommandEncoder()!; bl.copy(from:a,sourceOffset:0,to:dst,destinationOffset:0,size:px*16); bl.endEncoding(); cb.commit(); cb.waitUntilCompleted() }
  let dk=args["day"].map{1-Float($0)!} ?? sst(cfg.dk0,cfg.dk1,back); compose(pow(cfg.kdMin,dk),mixf(cfg.knDay,1,dk),mixf(cfg.exD,cfg.exN,dk),Float(fr),vid)
  print(String(format:"frame %d  %.1fs",fr,Date().timeIntervalSince(t))) } }
