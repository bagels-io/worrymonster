import type { Material, WebGLProgramParametersWithUniforms } from "three";

// Light the fur like the furniture around him: cool night ambience, fairy
// lights from both sides, and shade gathering towards the rug.
const roomLight = `
 vec3 furNormal=normalize(normal);
 float furHeight=clamp((vMapUv.y-.12)/.7,0.,1.);
 float grey=dot(outgoingLight,vec3(.3,.59,.11));
 outgoingLight=mix(vec3(grey),outgoingLight,.86);
 float shade=mix(.5,.8,smoothstep(0.,.75,furHeight));
 shade*=mix(.62,1.,smoothstep(.05,.85,furNormal.z));
 outgoingLight*=shade*vec3(.93,.86,.97);
 float lampLeft=smoothstep(.15,.95,dot(furNormal,normalize(vec3(-.85,.45,.3))));
 float lampRight=smoothstep(.2,1.,dot(furNormal,normalize(vec3(.85,.35,.3))));
 outgoingLight+=(grey*.8+.02)*vec3(1.,.62,.3)*(lampLeft*.42+lampRight*.3)*(.4+.6*furHeight);
`;

// Local motion fields in the same coordinate system as the sculpt.
// Move the coat independently of the eyes, leather, paws and brim.
export function coatMotion() {
  const uniforms = {
    shoulder: { value: [0, 0, 0] },
    clockFur: { value: 0 },
    wind: { value: 0 },
    twitch: { value: 0 },
    tip: { value: 0 },
    glance: { value: [0, 0] },
    belly: { value: 0 },
    standing: { value: 0 },
    swing: { value: 0 },
    hatKnock: { value: 0 },
    bagKnock: { value: 0 },
    toes: { value: 0 },
  };
  function apply(material: Material, region: "head" | "torso" | "arm") {
    material.customProgramCacheKey = () => region;
    material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        roomLight + "#include <opaque_fragment>",
      );
      shader.vertexShader =
        `
 uniform float clockFur,wind,twitch,tip,belly,toes,standing,swing,hatKnock,bagKnock;
 uniform vec2 glance;uniform vec3 shoulder;
 float patchWeight(vec2 p,vec2 c,vec2 r){
   vec2 d=(p-c)/r;
   return 1.-smoothstep(.38,1.,dot(d,d));
 }
 ` +
        shader.vertexShader.replace(
          "#include <morphtarget_vertex>",
          `
 #include <morphtarget_vertex>
 vec2 p=vec2(uv.x,1.-uv.y)*1024.;
 float fur=1.;
 float side=sign(p.x-512.);
 vec2 mirrored=vec2(abs(p.x-514.),p.y);
 ${
   region === "head"
     ? `
 float faceMask=patchWeight(mirrored,vec2(0.,470.),vec2(166.,116.));
 float hat=patchWeight(p,vec2(577.,261.),vec2(135.,103.));
 float horn=patchWeight(mirrored,vec2(182.,290.),vec2(46.,86.));
 fur=(1.-faceMask)*(1.-hat)*(1.-horn);
 float eye=patchWeight(mirrored,vec2(84.,438.),vec2(50.,46.));
 transformed.xy+=eye*glance;
 transformed.xy+=tip*hat*vec2((p.y-320.)*.21-6.,(p.x-550.)*.21+13.);
 transformed.xy+=hatKnock*hat*vec2((320.-p.y)*.46+15.,(560.-p.x)*.46-3.);
 float ear=smoothstep(177.,264.,mirrored.x)*patchWeight(mirrored,vec2(240.,422.),vec2(120.,88.));
 transformed.y+=ear*twitch*(side>0.?20.:-12.);
 transformed.z+=ear*twitch*10.;
 `
     : region === "torso"
       ? `
 float chest=1.-smoothstep(580.,770.,p.y);
 transformed.xy+=vec2(shoulder.x,shoulder.y+shoulder.z*(p.x-512.))*chest;
 float bag=patchWeight(p,vec2(345.,710.),vec2(94.,83.));
 float strap=1.-smoothstep(8.,26.,abs(p.y-646.+.43*(p.x-512.)));
 fur=(1.-bag)*(1.-strap)*(1.-smoothstep(770.,819.,p.y));
 float paw=patchWeight(mirrored,vec2(145.,820.),vec2(65.,56.));
 transformed.y+=max(0.,side*toes)*paw*12.;
 transformed.x+=toes*paw*6.;
 float tummy=patchWeight(p,vec2(515.,711.),vec2(211.,112.));
 transformed.z+=belly*tummy*24.;
 transformed.x+=belly*tummy*(p.x-512.)*.09;
 transformed.y+=belly*bag*6.;
 // Extend the lower body without translating the toe line.
 float knee=clamp((p.y-745.)/146.,0.,1.);
 transformed.y+=standing*109.*(1.-knee);
 transformed.z*=1.-.34*standing*knee;
 float satchel=patchWeight(p,vec2(344.,705.),vec2(122.,100.));
 float shoulder=strap*(1.-smoothstep(360.,650.,p.x));
 transformed.xy+=swing*vec2(satchel*(24.+.16*(p.y-706.)),max(satchel,shoulder)*22.+satchel*(p.x-343.)*.18);
 transformed.z+=swing*satchel*14.;
 transformed.xy+=bagKnock*satchel*vec2((p.y-690.)*.46-10.,(p.x-385.)*.46-16.);
 `
       : `fur=1.-smoothstep(663.,717.,p.y);`
 }
 float phase=clockFur*2.8+.039*p.y+.014*p.x;
 float ripple=sin(phase)+.46*sin(phase*2.2+p.x*.064);
 transformed.xyz+=wind*fur*vec3(2.4*ripple,2.*cos(phase+p.x*.022),3.5*ripple);
 `,
        );
    };
  }
  return { apply, uniforms };
}
