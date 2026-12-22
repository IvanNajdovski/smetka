import { useContext } from 'react';

import { ConnectionContext } from './Connection.context';

export const useConnection = () => useContext(ConnectionContext);
