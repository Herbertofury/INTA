import React, {lazy, Suspense} from 'react';
export default function dynamic(load, options) {
  const Component = lazy(async () => ({default: await load()}));
  const Loading = options.loading;
  return props => <Suspense fallback={Loading ? <Loading/> : null}><Component {...props}/></Suspense>;
}
