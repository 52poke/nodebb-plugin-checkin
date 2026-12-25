'use strict';

const user = nodebb.require('./src/user');
const db = nodebb.require('./src/database');
const notifications = nodebb.require('./src/notifications');
const helpers = nodebb.require('./src/controllers/helpers');
const config = nodebb.require('nconf').get('checkin') || {
	postReward: true,
	rewards: [
		{ continuousDay: 1, firstReward: 20, minReward: 5, maxReward: 9 },
		{ continuousDay: 7, firstReward: 40, minReward: 10, maxReward: 19 },
	],
};
const checkingIn = new Set();

function dateKey(timestamp) {
	const date = new Date(timestamp);
	return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('');
}

exports.navigation = async items => items.concat({
	route: '/checkin', title: '[[checkin:check-in]]', enabled: true,
	iconClass: 'fa-id-badge', text: '[[checkin:check-in]]',
});

exports.fields = async (data) => {
	data.whitelist.push('checkinContinuousDays', 'checkinPendingReward');
	return data;
};

exports.reward = async (payload) => {
	const { uid } = payload.post;
	if (!config.postReward || !(uid > 0)) {
		return payload;
	}
	const pending = Number(await user.getUserField(uid, 'checkinPendingReward'));
	if (pending > 0 && await db.isSortedSetMember(`checkin-plugin:${dateKey(Date.now())}`, uid)) {
		await user.setUserField(uid, 'checkinPendingReward', 0);
		await user.incrementUserReputationBy(uid, pending);
		const notification = await notifications.create({
			bodyShort: `[[checkin:post-message, ${pending}]]`,
			nid: `checkin_${uid}`, from: uid, path: '/checkin',
		});
		await notifications.push(notification, uid);
	}
	return payload;
};

async function checkIn(uid, now, today) {
	const yesterday = dateKey(now - 86400000);
	const [rank, consecutive, previous, total] = await Promise.all([
		db.increment(`checkin-plugin:rank:${today}`),
		db.isSortedSetMember(`checkin-plugin:${yesterday}`, uid),
		user.getUserField(uid, 'checkinContinuousDays'),
		db.sortedSetCard(`checkin-plugin:user:${uid}`),
	]);
	const days = consecutive ? (Number(previous) || 0) + 1 : 1;
	const tier = config.rewards.findLast(item => days >= (item.continuousDay || 1));
	const reward = Number(rank) === 1 ? tier.firstReward :
		tier.minReward + Math.floor(Math.random() * (tier.maxReward - tier.minReward + 1));
	await Promise.all([
		db.sortedSetAdd(`checkin-plugin:${today}`, rank, uid),
		db.sortedSetAdd(`checkin-plugin:user:${uid}`, now, today),
		db.sortedSetAdd('checkin-plugin:continuous', days, uid),
		db.sortedSetAdd('checkin-plugin:total', total + 1, uid),
		user.setUserFields(uid, { checkinContinuousDays: days, checkinPendingReward: config.postReward ? reward : 0 }),
		user.incrementUserReputationBy(uid, reward),
	]);
	return reward;
}

exports.page = async ({ uid }, res) => {
	const now = Date.now();
	const today = dateKey(now);
	if (checkingIn.has(uid)) {
		throw new Error('[[checkin:too-busy]]');
	}
	checkingIn.add(uid);
	let reward;
	try {
		if (!await db.isSortedSetMember(`checkin-plugin:${today}`, uid)) {
			reward = await checkIn(uid, now, today);
		}
	} finally {
		checkingIn.delete(uid);
	}

	const [total, rank, data, ...lists] = await Promise.all([
		db.sortedSetCard(`checkin-plugin:user:${uid}`),
		db.sortedSetScore(`checkin-plugin:${today}`, uid),
		user.getUserFields(uid, ['checkinContinuousDays', 'checkinPendingReward']),
		db.getSortedSetRangeWithScores(`checkin-plugin:${today}`, 0, 9),
		db.getSortedSetRevRangeWithScores('checkin-plugin:continuous', 0, 9),
		db.getSortedSetRevRangeWithScores('checkin-plugin:total', 0, 9),
	]);
	const uids = [...new Set(lists.flat().map(item => item.value))];
	const users = await user.getUsersFields(uids, ['uid', 'username', 'userslug']);
	const byUid = new Map(users.map(u => [String(u.uid), u]));
	const title = '[[checkin:check-in]]';
	res.render('checkin', {
		title, breadcrumbs: helpers.buildBreadcrumbs([{ text: title }]),
		rank, total, reward, continuousDay: data.checkinContinuousDays,
		postReward: config.postReward && data.checkinPendingReward > 0,
		boards: lists.map((list, i) => ({
			title: ['checkin:today-rank', 'checkin:continuous-rank', 'checkin:total-rank'][i],
			today: i === 0,
			members: list.filter(item => byUid.has(String(item.value))).map(item => ({
				...byUid.get(String(item.value)), score: item.score,
			})),
		})),
	});
};

exports.init = async ({ router, middleware }) => {
	const routes = nodebb.require('./src/routes/helpers');
	routes.setupPageRoute(router, '/checkin', [middleware.ensureLoggedIn], exports.page);
};
