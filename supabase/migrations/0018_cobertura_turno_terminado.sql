-- =====================================================================
-- Jornix · 0018 · Cobertura de turnos que ya terminaron
-- ---------------------------------------------------------------------
-- El turno de cobertura empieza en max(inicio del turno, ahora) y termina con el
-- original. Si el turno ya terminó (o le queda menos de 1 hora, la duración mínima
-- de un turno), el insert rompía las restricciones de `turnos` con un error técnico
-- ("violates check constraint turnos_check"). Ahora se avisa con un mensaje claro:
-- esas faltas no se cubren, se justifican.
-- =====================================================================

create or replace function public.asignar_cubrefaltas(p_falta uuid, p_empleado uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_falta faltas; v_turno turnos; v_inicio timestamptz; v_nuevo uuid;
begin
  perform exigir_permiso('cobertura.asignar');
  select * into v_falta from faltas where id = p_falta and empresa_id = auth_empresa_id() for update;
  if not found then raise exception 'Falta inexistente'; end if;
  if v_falta.estado not in ('abierta','sin_cubrir') then raise exception 'La falta ya fue resuelta'; end if;
  if not exists (select 1 from empleados where id = p_empleado and empresa_id = v_falta.empresa_id and estado = 'activo') then
    raise exception 'Cubrefaltas inválido';
  end if;
  select * into v_turno from turnos where id = v_falta.turno_id;

  v_inicio := greatest(v_turno.inicio, date_trunc('minute', now()));
  if v_turno.fin - v_inicio < interval '1 hour' then
    raise exception using message = case when v_turno.fin <= v_inicio
      then 'El turno ya terminó: no se puede cubrir. Si corresponde, justificá la falta.'
      else 'Al turno le queda menos de una hora: no se puede cubrir. Si corresponde, justificá la falta.' end;
  end if;

  insert into turnos (empresa_id, sitio_id, empleado_id, inicio, fin, pausa_min, estado, es_cobertura, turno_original_id, notas)
  values (v_turno.empresa_id, v_turno.sitio_id, p_empleado, v_inicio, v_turno.fin, v_turno.pausa_min,
          'planificado', true, v_turno.id, 'Cobertura de falta')
  returning id into v_nuevo;

  update faltas set estado = 'cubierta', cubrefaltas_id = p_empleado, turno_cobertura_id = v_nuevo,
                    resuelta_por = auth.uid(), resuelta_en = now()
   where id = p_falta;
  return v_nuevo;
end $$;
grant execute on function public.asignar_cubrefaltas(uuid, uuid) to authenticated;
