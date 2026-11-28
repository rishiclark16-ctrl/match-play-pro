import { motion } from 'framer-motion';
import { Trophy } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import {
  gameCardBase,
  gameCardSelected,
  iconBoxClass,
  iconClass,
  springTransition,
  gameDetailPanel,
  stakeRow,
  stakeCurrency,
  stakeInput,
  stakeSuffix,
  optionRow,
  optionCheckbox,
} from '../formatStepStyles';
import { ProLabel } from './ProLabel';

export interface NassauSectionProps {
  nassauEnabled: boolean;
  nassauStakes: string;
  nassauAutoPress: boolean;
  /** Players in the round. With 3+ everyone plays everyone and presses are off. */
  playerCount?: number;
  canUseGame: (game: string) => boolean;
  onNassauEnabledChange: (enabled: boolean) => void;
  onNassauStakesChange: (stakes: string) => void;
  onNassauAutoPressChange: (autoPress: boolean) => void;
  onProFeatureBlock: (label: string) => void;
}

export function NassauSection({
  nassauEnabled, nassauStakes, nassauAutoPress, playerCount = 2,
  canUseGame,
  onNassauEnabledChange, onNassauStakesChange, onNassauAutoPressChange,
  onProFeatureBlock,
}: NassauSectionProps) {
  const allowed = canUseGame('nassau');
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 1 * 0.04, ...springTransition }}
      whileTap={{ scale: 0.99 }}
      onClick={() => { if (allowed) onNassauEnabledChange(!nassauEnabled); else onProFeatureBlock('Nassau'); }}
      className={cn(
        gameCardBase,
        nassauEnabled && allowed && gameCardSelected,
        !allowed && 'opacity-70'
      )}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className={iconBoxClass(nassauEnabled && allowed, !allowed)}>
            <Trophy className={iconClass(nassauEnabled && allowed, !allowed)} />
          </div>
          <div>
            <p className="font-semibold text-[16px] text-foreground flex items-center gap-2">
              Nassau{!allowed && <ProLabel />}
            </p>
            <p className="text-[13px] text-muted-foreground mt-0.5 leading-snug">Front 9 + Back 9 + Overall</p>
          </div>
        </div>
        <Switch
          checked={nassauEnabled}
          disabled={!allowed}
          onCheckedChange={(checked) => { if (allowed) onNassauEnabledChange(checked); else onProFeatureBlock('Nassau'); }}
          onClick={e => e.stopPropagation()}
        />
      </div>

      {nassauEnabled && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          transition={springTransition}
          className={gameDetailPanel}
          onClick={e => e.stopPropagation()}
        >
          <div className={stakeRow}>
            <span className={stakeCurrency}>$</span>
            <Input
              type="number" placeholder="5" value={nassauStakes}
              onChange={e => onNassauStakesChange(e.target.value)}
              className={stakeInput}
              min={1}
            />
            <span className={stakeSuffix}>per bet</span>
          </div>

          {playerCount > 2 ? (
            <p className="text-[13px] text-muted-foreground leading-snug pt-1">
              Everyone plays everyone on each bet. Presses need two players.
            </p>
          ) : (
            <div className={optionRow}>
              <Checkbox
                id="autopress" checked={nassauAutoPress}
                className={optionCheckbox}
                onCheckedChange={checked => onNassauAutoPressChange(checked === true)}
              />
              <label htmlFor="autopress">Auto-press when 2 down</label>
            </div>
          )}
        </motion.div>
      )}
    </motion.div>
  );
}
