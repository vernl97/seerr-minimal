import PageTitle from '@app/components/Common/PageTitle';
import { formatMessage } from '@app/utils/formatMessage';
import { ArrowRightCircleIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';

const messages = {
  errormessagewithcode: '{statusCode} - {error}',
  pagenotfound: 'Page Not Found',
  returnHome: 'Return Home',
};

const Custom404 = () => {
  return (
    <div className="error-message">
      <PageTitle title={messages.pagenotfound} />
      <div className="text-4xl">
        {formatMessage(messages.errormessagewithcode, {
          statusCode: 404,
          error: messages.pagenotfound,
        })}
      </div>
      <Link href="/" className="mt-2 flex">
        {messages.returnHome}
        <ArrowRightCircleIcon className="ml-2 h-6 w-6" />
      </Link>
    </div>
  );
};

export default Custom404;
