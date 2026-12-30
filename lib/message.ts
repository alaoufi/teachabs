import type { CustomerOrder } from './store'

export function statusText(o: Pick<CustomerOrder, 'number' | 'status' | 'remind_count'>) {
  switch (o.status) {
    case 'preparing': return `طلبك رقم ${o.number} قيد التحضير`
    case 'ready': return o.remind_count > 0
      ? `تذكير${o.remind_count > 1 ? ` ${o.remind_count}` : ''}: طلبك رقم ${o.number} جاهز وينتظرك`
      : `طلبك رقم ${o.number} جاهز`
    case 'picked_up': return `تم استلام الطلب ${o.number}`
    case 'cancelled': return `أُلغي الطلب ${o.number}`
    case 'expired': return 'لا يوجد طلب حالي'
  }
}
