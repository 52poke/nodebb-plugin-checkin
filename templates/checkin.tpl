<div class="d-flex flex-column gap-3">
	<!-- IMPORT partials/breadcrumbs.tpl -->
	<div class="alert alert-{{{ if reward }}}success{{{ else }}}info{{{ end }}}">
		{{{ if reward }}}
		<strong>{{tx("checkin:success")}}</strong> {{tx("checkin:success-message", reward)}}
		{{{ end }}}
		{{tx("checkin:info-message", rank)}} {{tx("checkin:days-message", continuousDay, total)}}
		{{{ if postReward }}}{{tx("checkin:post-reward")}}{{{ end }}}
	</div>
	<div class="row g-4">
		{{{ each boards }}}
		<section class="col-md-4">
			<h2 class="h5">{{tx(./title)}}</h2>
			<table class="table">
				<thead><tr><th>{{tx("checkin:member")}}</th><th>{{{ if ./today }}}#{{{ else }}}{{tx("checkin:days")}}{{{ end }}}</th></tr></thead>
				<tbody>
					{{{ each ./members }}}
					<tr><td><a href="{config.relative_path}/user/{./userslug}">{./username}</a></td><td>{./score}</td></tr>
					{{{ end }}}
				</tbody>
			</table>
		</section>
		{{{ end }}}
	</div>
</div>
