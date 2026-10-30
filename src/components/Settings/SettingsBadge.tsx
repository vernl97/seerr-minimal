import Badge from '@app/components/Common/Badge';
import Tooltip from '@app/components/Common/Tooltip';
import globalMessages from '@app/i18n/globalMessages';

const messages = {
  advancedTooltip:
    'Incorrectly configuring this setting may result in broken functionality',
  experimentalTooltip:
    'Enabling this setting may result in unexpected application behavior',
  restartrequiredTooltip:
    'Seerr must be restarted for changes to this setting to take effect',
};

const SettingsBadge = ({
  badgeType,
  className,
}: {
  badgeType: 'advanced' | 'experimental' | 'restartRequired';
  className?: string;
}) => {
  switch (badgeType) {
    case 'advanced':
      return (
        <Tooltip content={messages.advancedTooltip}>
          <Badge badgeType="danger" className={className}>
            {globalMessages.advanced}
          </Badge>
        </Tooltip>
      );
    case 'experimental':
      return (
        <Tooltip content={messages.experimentalTooltip}>
          <Badge badgeType="warning">{globalMessages.experimental}</Badge>
        </Tooltip>
      );
    case 'restartRequired':
      return (
        <Tooltip content={messages.restartrequiredTooltip}>
          <Badge badgeType="primary" className={className}>
            {globalMessages.restartRequired}
          </Badge>
        </Tooltip>
      );
    default:
      return null;
  }
};

export default SettingsBadge;
