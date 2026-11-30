// Usage: node export_frame.js <sceneId> <seconds> <out.svg> [particles] [swarm]
const Sim = require('./sim.js');
const [scene = 'yr', secs = '6', out = 'frame.svg', n = '6000', swarm = '0.45'] = process.argv.slice(2);
const rng = Sim.mulberry32(42);
const S = Sim.create({ rng });
S.params.swarm = +swarm;
S.setParticleCount(+n);
const st = Sim.createStream(S, rng);
st.auto = false; st.setScene(scene);
const dt = 1 / 60;
for (let i = 0; i < +secs * 60; i++) { st.tick(dt); S.step(dt); }
require('fs').writeFileSync(out, Sim.toSVG(S, 1000));
console.log('wrote', out, 'mass', S.mass.toFixed(1));
