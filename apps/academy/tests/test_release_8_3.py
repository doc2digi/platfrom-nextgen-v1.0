"""Run with Python 3 from any directory; no third-party dependencies."""
import json, math, pathlib, unittest, itertools
source=pathlib.Path(__file__).resolve().parents[1]/'src/interactive/remainingPython.ts'
algorithms=json.loads(source.read_text().split('export const algorithms = ',1)[1].split(' as const;',1)[0])
def run(name,params):
    ns={'params':params};exec(algorithms[name],ns);result=ns['result'];json.dumps(result,allow_nan=False);return result
class Tests(unittest.TestCase):
    def test_sampling(self):
        for k,p in itertools.product(range(1,6),[.1,.5,.9,1]):
            r=run('sampling',dict(logits=[4,2.5,1.8,1.2,.8],k=k,p=p))
            self.assertAlmostEqual(sum(r['top_k']),1);self.assertAlmostEqual(sum(r['top_p']),1);self.assertEqual(sum(x>0 for x in r['top_k']),k)
    def test_optimizer(self):
        for method,rate in itertools.product(['sgd','momentum','adam'],[.01,.1,.2]):
            r=run('optimizer',dict(state=dict(x=3,y=2,vx=0,vy=0,sx=0,sy=0,t=0),method=method,rate=rate));self.assertEqual(r['t'],1);self.assertGreaterEqual(r['sx'],0);self.assertGreaterEqual(r['sy'],0)
    def test_workflow(self):
        for pattern,fail,retry,shared,budget in itertools.product(['sequential','parallel','supervisor'],[False,True],[False,True],[False,True],[1,7,12]):
            r=run('multiagent',dict(pattern=pattern,fail=fail,retry=retry,shared=shared,budget=budget));self.assertLessEqual(r['cost'],budget);self.assertEqual(r['cost'],sum(e['cost'] for e in r['events']));self.assertFalse(r['success'] and not shared)
    def test_regression(self):
        self.assertEqual(run('regression',dict(slope=2,intercept=1,x=[1,2,3],y=[3,5,7]))['mse'],0)
    def test_guard(self):
        for enabled in [True,False]:
            r=run('guard',dict(cases=[dict(name='ordinary',risk='none'),dict(name='action',risk='action')],controls=dict(action=enabled)));self.assertFalse(r[0]['unsafe']);self.assertEqual(r[1]['blocked'],enabled);self.assertEqual(r[1]['unsafe'],not enabled)
if __name__=='__main__':unittest.main()
