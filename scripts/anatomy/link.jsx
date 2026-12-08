import React from 'react';
export default function Link({href, ...props}) {
  return <a {...props} href={href === '/' || href === '/explore' ? './index.html' : href}/>;
}
