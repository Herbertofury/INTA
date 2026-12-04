/**
 * Replace the two generated Embind dispatchers with equivalent closures.
 * The pinned Basis decoder and WASM are otherwise unchanged.
 */
export function makeBasisCspCompatible(script) {
  const invokerStart = script.indexOf('function craftInvokerFunction(');
  const invokerEnd = script.indexOf('var __embind_register_class_constructor=', invokerStart);
  const methodStart = script.indexOf('var __emval_get_method_caller=');
  const methodEnd = script.indexOf('var __emval_get_module_property=', methodStart);
  if (invokerStart < 0 || invokerEnd < invokerStart || methodStart < invokerEnd || methodEnd < methodStart) {
    throw Error('Unexpected Basis transcoder bindings.');
  }

  const invoke = [
    'function craftInvokerFunction(name,types,classType,invoke,target){',
    '  const method=types[1]!==null&&classType!==null;',
    '  const params=types.slice(method?1:2);',
    '  const needsStack=usesDestructorStack(types);',
    '  return createNamedFunction(name,function(...values){',
    "    if(values.length!==types.length-2)throwBindingError('Invalid argument count for '+name);",
    '    const stack=needsStack?[]:null;',
    '    if(method)values.unshift(this);',
    '    const wired=params.map((type,index)=>type.toWireType(stack,values[index]));',
    '    const result=invoke(target,...wired);',
    '    if(needsStack)runDestructors(stack);',
    '    else params.forEach((type,index)=>{const release=type.destructorFunction;if(release!==null)release(wired[index]);});',
    "    if(types[0].name!=='void')return types[0].fromWireType(result);",
    '  });',
    '}',
  ].join('\n');
  const callers = [
    'var __emval_get_method_caller=(count,args,kind)=>{',
    '  const types=emval_lookupTypes(count,args);',
    '  const resultType=types.shift();',
    '  return emval_addMethodCaller((object,method,destructors,buffer)=>{',
    '    let offset=0;',
    '    const values=types.map(type=>{',
    '      const value=type.readValueFromPointer(buffer+offset);',
    '      offset+=type.argPackAdvance;',
    '      return value;',
    '    });',
    '    const result=kind===1?Reflect.construct(method,values):method.apply(kind===0?object:values.shift(),values);',
    '    if(!resultType.isVoid)return emval_returnValue(resultType,destructors,result);',
    '  });',
    '};',
  ].join('\n');
  return script.slice(0,invokerStart) + invoke + script.slice(invokerEnd,methodStart) +
    callers + script.slice(methodEnd);
}
