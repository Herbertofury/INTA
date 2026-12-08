import React from 'react';
import {createRoot} from 'react-dom/client';
import {Explorer} from '@/components/explorer/Explorer';
import {AssemblyGuide} from '@/components/assembly/AssemblyGuide';
import {useExplorer} from '@/lib/store';
import {getComponent} from '@/lib/components';
const params = new URLSearchParams(location.search);
const component = params.get('part') || 'pc-case';
if (getComponent(component)) useExplorer.getState().select(component);
class Boundary extends React.Component {
  state = {error: false};
  static getDerivedStateFromError() { return {error: true}; }
  render() {
    if (this.state.error) return <p>The 3D viewer could not start. Use the hardware controls in the surrounding workspace or <a href="https://pc-anatomy.brickshow.site/assembly">read the original assembly guide</a>.</p>;
    return this.props.children;
  }
}
createRoot(document.getElementById('root')).render(<Boundary>{params.has('assembly') ? <AssemblyGuide/> : <Explorer/>}</Boundary>);
