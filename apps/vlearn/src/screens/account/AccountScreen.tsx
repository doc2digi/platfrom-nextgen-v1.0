import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { isLearnerRole } from '../../../../../packages/domain/src/auth/accountAccess';
import { LearnerAccountScreen } from './LearnerAccountScreen';
import { CreatorAccountScreen } from './CreatorAccountScreen';
import { CodingPreferencesProfile } from '../../../../academy/src/coding/CodingPreferences';

export function AccountScreen() {
  const { accountAccess } = useAuth();
  return <><p className="p-4"><a className="font-semibold underline" href="https://auth.cogverseai.com/account?product=vlearn">Manage your CogverseAI profile, security and billing settings</a></p>{isLearnerRole(accountAccess.role) ? <LearnerAccountScreen /> : <CreatorAccountScreen />}<CodingPreferencesProfile /></>;
}
