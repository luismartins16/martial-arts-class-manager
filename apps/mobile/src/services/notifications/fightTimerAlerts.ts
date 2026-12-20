import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { FightTimerPhase, FightTimerState } from '../../domain/fightTimer';

const ANDROID_CHANNEL_ID = 'demo-fight-timer-v1';
const MAX_SCHEDULED_TRANSITIONS = 40;

function isFightTimerNotification(
  request: Notifications.NotificationRequest,
  sessionId: string,
) {
  return request.content.data?.kind === 'fight-timer'
    && request.content.data?.sessionId === sessionId;
}

async function configureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: 'Cronómetro de luta',
    description: 'Sinal sonoro nas mudanças entre luta e descanso.',
    importance: Notifications.AndroidImportance.MAX,
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: [0, 250, 150, 500],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

export async function cancelFightTimerAlerts(sessionId: string): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const matching = scheduled.filter((request) => isFightTimerNotification(request, sessionId));
    await Promise.all(
      matching.map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier)),
    );
  } catch {
    // O cronómetro local nunca deve ficar bloqueado por uma falha nas notificações.
  }
}

export async function scheduleFightTimerAlerts(timer: FightTimerState): Promise<boolean> {
  await cancelFightTimerAlerts(timer.sessionId);
  if (!timer.isRunning || !timer.phaseEndsAt) return true;

  try {
    await configureAndroidChannel();
    let permissions = await Notifications.getPermissionsAsync();
    if (permissions.status === 'undetermined') {
      permissions = await Notifications.requestPermissionsAsync();
    }
    if (permissions.status !== 'granted') return false;

    let phase: FightTimerPhase = timer.phase;
    let periodNumber = timer.periodNumber;
    let transitionAt = Date.parse(timer.phaseEndsAt);
    if (!Number.isFinite(transitionAt)) return false;

    for (let index = 0; index < MAX_SCHEDULED_TRANSITIONS; index += 1) {
      const fightEnded = phase === 'FIGHT';
      await Notifications.scheduleNotificationAsync({
        identifier: `demo-fight-timer:${timer.sessionId}:${index}`,
        content: {
          title: fightEnded ? `Fim da luta ${periodNumber}` : `Fim do descanso ${periodNumber}`,
          body: fightEnded
            ? `Descanso ${periodNumber} começou.`
            : `Luta ${periodNumber + 1} começou.`,
          sound: 'default',
          data: { kind: 'fight-timer', sessionId: timer.sessionId },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(transitionAt),
          ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
        },
      });

      if (fightEnded) {
        phase = 'REST';
        transitionAt += timer.restSeconds * 1000;
      } else {
        phase = 'FIGHT';
        periodNumber += 1;
        transitionAt += timer.fightSeconds * 1000;
      }
    }
    return true;
  } catch {
    return false;
  }
}
