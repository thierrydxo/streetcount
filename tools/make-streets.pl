#!/usr/bin/perl
# Turn an Overpass "out geom" JSON download into streets.json, the compact street map the app draws.
# Usage: perl make-streets.pl raw.json > streets.json
# Data © OpenStreetMap contributors, ODbL. The app shows that credit on the map.
#
# Output: {"b":[w,s,e,n],"f":[[cls,x0,y0,dx1,dy1,...],...]}
#   coordinates are integers in 1e-5 degrees (about 1 m), each pair after the first is a delta.
#   cls: m major road, r minor street, p path/cycleway, v river, w water, g park, s beach, o ocean
use strict; use warnings; use JSON::PP;

my ($W, $S, $E, $N) = (-122.065, 36.950, -121.990, 36.990);   # area the app shows
my $raw = do { local $/; open my $fh, '<', $ARGV[0] or die "read $ARGV[0]: $!"; <$fh> };
my $els = decode_json($raw)->{elements};

my %major = map { $_ => 1 } qw(motorway trunk primary secondary tertiary motorway_link trunk_link primary_link secondary_link tertiary_link);
my %minor = map { $_ => 1 } qw(unclassified residential living_street pedestrian);
my %path  = map { $_ => 1 } qw(cycleway path);

# Douglas-Peucker on [lng,lat] points, longitude scaled so the tolerance is in true metres.
my $K = cos(36.97 * 3.14159265 / 180);
sub dp {
  my ($p, $tol) = @_;
  return $p if @$p < 3;
  my ($a, $b) = ($p->[0], $p->[-1]);
  my ($ax, $ay, $bx, $by) = ($a->[0] * $K, $a->[1], $b->[0] * $K, $b->[1]);
  my ($dx, $dy) = ($bx - $ax, $by - $ay); my $len2 = $dx * $dx + $dy * $dy;
  my ($imax, $dmax) = (0, 0);
  for my $i (1 .. $#$p - 1) {
    my ($x, $y) = ($p->[$i][0] * $K, $p->[$i][1]);
    my $t = $len2 ? (($x - $ax) * $dx + ($y - $ay) * $dy) / $len2 : 0; $t = 0 if $t < 0; $t = 1 if $t > 1;
    my ($ex, $ey) = ($ax + $t * $dx - $x, $ay + $t * $dy - $y); my $d = $ex * $ex + $ey * $ey;
    ($imax, $dmax) = ($i, $d) if $d > $dmax;
  }
  return [$a, $b] if $dmax <= $tol * $tol;
  my $l = dp([@$p[0 .. $imax]], $tol); my $r = dp([@$p[$imax .. $#$p]], $tol);
  return [@$l[0 .. $#$l - 1], @$r];
}
sub enc {
  my ($cls, $pts) = @_;
  my @o = ($cls); my ($px, $py);
  for my $q (@$pts) {
    my ($x, $y) = (int($q->[0] * 1e5 + ($q->[0] < 0 ? -0.5 : 0.5)), int($q->[1] * 1e5 + 0.5));
    if (defined $px) { next if $x == $px && $y == $py; push @o, $x - $px, $y - $py } else { push @o, $x, $y }
    ($px, $py) = ($x, $y);
  }
  return @o > 3 ? \@o : undef;
}
sub touches { my $p = shift; for (@$p) { return 1 if $_->[0] >= $W && $_->[0] <= $E && $_->[1] >= $S && $_->[1] <= $N } 0 }

my (@feat, @coast);
for my $e (@$els) {
  next unless $e->{type} eq 'way' && $e->{geometry};
  my $t = $e->{tags} || {};
  my $pts = [map { [$_->{lon}, $_->{lat}] } grep { defined $_->{lon} } @{ $e->{geometry} }];
  next unless @$pts > 1;
  if (($t->{natural} // '') eq 'coastline') { push @coast, $pts; next }
  next unless touches($pts);
  my $cls = $major{$t->{highway} // ''} ? 'm' : $minor{$t->{highway} // ''} ? 'r' : $path{$t->{highway} // ''} ? 'p'
          : ($t->{waterway} // '') eq 'river' ? 'v' : ($t->{natural} // '') eq 'water' ? 'w'
          : ($t->{leisure} // '') eq 'park' ? 'g' : ($t->{natural} // '') eq 'beach' ? 's' : next;
  my $tol = $cls =~ /[gsw]/ ? 0.00003 : 0.000012;
  my $f = enc($cls, dp($pts, $tol)); push @feat, $f if $f;
}

# Ocean: join coastline ways end to end, keep the longest chain near the city,
# then close it far to the south so the fill covers the bay.
my $key = sub { sprintf '%.7f,%.7f', @{ $_[0] } };
my @chains;
while (@coast) {
  my $c = shift @coast; my $grew = 1;
  while ($grew) {
    $grew = 0;
    for my $i (0 .. $#coast) {
      my $o = $coast[$i];
      if ($key->($c->[-1]) eq $key->($o->[0])) { push @$c, @$o[1 .. $#$o]; splice @coast, $i, 1; $grew = 1; last }
      if ($key->($o->[-1]) eq $key->($c->[0])) { unshift @$c, @$o[0 .. $#$o - 1]; splice @coast, $i, 1; $grew = 1; last }
    }
  }
  push @chains, $c;
}
my ($best, $bestN) = (undef, 0);
for my $c (@chains) {   # longest run of points inside a band around the view
  my @run;
  for my $q (@$c, undef) {
    if ($q && $q->[0] >= $W - 0.03 && $q->[0] <= $E + 0.03 && $q->[1] >= $S - 0.03 && $q->[1] <= $N + 0.03) { push @run, $q; next }
    ($best, $bestN) = ([@run], scalar @run) if @run > $bestN; @run = ();
  }
}
if ($best && @$best > 2) {
  my $line = dp($best, 0.00002); my $south = $S - 0.1;
  my @poly = (@$line, [$line->[-1][0], $south], [$line->[0][0], $south], $line->[0]);
  unshift @feat, enc('o', \@poly);
  push @feat, enc('c', $line);   # shoreline edge
}

my %rank = (o => 0, s => 1, g => 2, w => 3, v => 4, c => 5, p => 6, r => 7, m => 8);
@feat = sort { $rank{ $a->[0] } <=> $rank{ $b->[0] } } @feat;
print JSON::PP->new->canonical->encode({ b => [$W, $S, $E, $N], f => \@feat });
my %n; $n{ $_->[0] }++ for @feat;
print STDERR join(' ', map { "$_=$n{$_}" } sort keys %n), "\n";
