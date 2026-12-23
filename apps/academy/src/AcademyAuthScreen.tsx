import { Check, Sparkles } from 'lucide-react';
import { PasswordlessAuthScreen } from '../../vlearn/src/screens/public/PasswordlessAuthScreen';
import { AcademyLearningIllustration } from './AcademyLearningIllustration';
import './academy-auth.css';

export function AcademyAuthScreen({ register = false, onHome }: { register?: boolean; product?: 'academy'; onHome?: () => void }) {
  return <PasswordlessAuthScreen product="academy" register={register} onHome={onHome} hero={
    <aside className="academy-auth-story" aria-label="Academy overview">
      <span className="academy-auth-story__eyebrow"><Sparkles size={15} aria-hidden="true"/> A LITTLE CURIOSITY. A WORLD OF POSSIBILITY.</span>
      <h2>Make room for{' '}<br/><em>something new.</em></h2>
      <p>Your place to explore, experiment, and turn small discoveries into lasting skills.</p>
      <div className="academy-auth-story__art"><AcademyLearningIllustration/></div>
      <div className="academy-auth-story__features"><span><Check size={15} aria-hidden="true"/>Learn at your pace</span><span><Check size={15} aria-hidden="true"/>Build by doing</span></div>
    </aside>
  }/>;
}
