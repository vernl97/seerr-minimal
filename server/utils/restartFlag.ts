import type { MainSettings } from '@server/lib/settings';
import { getSettings } from '@server/lib/settings';

// Both are applied once when the Express app is built.
class RestartFlag {
  private bootSettings: Pick<MainSettings, 'csrfProtection' | 'trustProxy'>;

  public initializeSettings({
    csrfProtection,
    trustProxy,
  }: MainSettings): void {
    this.bootSettings = { csrfProtection, trustProxy };
  }

  public isSet(): boolean {
    const { main } = getSettings();

    return (
      this.bootSettings.csrfProtection !== main.csrfProtection ||
      this.bootSettings.trustProxy !== main.trustProxy
    );
  }
}

const restartFlag = new RestartFlag();

export default restartFlag;
