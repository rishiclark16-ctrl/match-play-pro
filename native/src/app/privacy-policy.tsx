import { LegalScreen, PRIVACY } from '../features/legal';

export default function Route() {
  return <LegalScreen doc={PRIVACY} testID="privacy-screen" />;
}
