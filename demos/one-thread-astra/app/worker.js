import { SIZE } from './pattern.js';
import { owl } from './owl.js';
import { solve } from './solver.js';

self.onmessage = ({ data }) => {
  const target = data || owl(SIZE);
  const path = solve(target, !data, step => self.postMessage({ step }));
  self.postMessage({ path, target }, [target.buffer]);
};
