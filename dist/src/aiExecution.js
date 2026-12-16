"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.replaceWithSignal = replaceWithSignal;
async function replaceWithSignal(deps, attempts = 15) {
    const before = await deps.readPositions();
    const tickets = before.map(p => p.ticket).filter((t) => !!t);
    if (tickets.length)
        await deps.close(tickets);
    const left = await deps.readPositions();
    const closed = tickets.filter(t => !left.some(p => p.ticket === t));
    const done = (status, reason, ticket = null) => ({ status, reason, closed, ticket });
    if (left.length)
        return done('CHECK_ACCOUNT', 'previous_position_could_not_be_closed');
    const order = await deps.revalidate();
    if (!order)
        return done('NOT_OPENED', 'signal_failed_recheck_after_close');
    const { outcome } = await deps.submit(order);
    if (!['executed_confirmed', 'executed_unconfirmed'].includes(outcome))
        return done('NOT_OPENED', `order_${outcome}`);
    let ticket = null;
    for (let i = 0; i < attempts && !ticket; i++) {
        ticket = (await deps.readPositions()).find(p => p.ticket && !tickets.includes(p.ticket) && p.side === order.side && Math.abs(p.lots - order.lots) < 0.001)?.ticket ?? null;
        if (!ticket)
            await deps.wait(700);
    }
    if (!ticket)
        return done('CHECK_ACCOUNT', 'order_clicked_but_ticket_not_found');
    try {
        await deps.setStops(ticket, order.stopLoss, order.takeProfit);
    }
    catch (error) {
        // Never leave a trade without the stops it was sized for.
        await deps.close([ticket]);
        const stillOpen = (await deps.readPositions()).some(p => p.ticket === ticket);
        return done(stillOpen ? 'CHECK_ACCOUNT' : 'NOT_OPENED', `stops_not_verified:${error instanceof Error ? error.message : error}`, ticket);
    }
    return done('EXECUTED', 'ok', ticket);
}
